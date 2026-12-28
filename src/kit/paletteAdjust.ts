// PaletteAdjust: een-op-een uit ColairCore (Sources/ColairCore/PaletteAdjust.swift, S-145). Aanpassen voor het hele
// palet, zoals Foto's een foto aanpast: Licht, Verzadiging en Temperatuur, elk van −100 tot +100 in stappen van 5.
// In OKLCH, met de tint gelijk:
// - Licht schuift de lichtheid een deel van de weg naar wit (+) of zwart (−). Elke kleur schuift hetzelfde deel van
//   zijn eigen weg, dus de volgorde van licht naar donker blijft.
// - Verzadiging schuift de chroma een deel van de weg naar de grootste chroma die sRGB heeft bij die lichtheid en
//   tint (+), of naar grijs (−).
// - Temperatuur is ColorTemperature (S-112): 20 is één stap warmer, dus ±100 is vijf stappen. Tussen twee stappen
//   gaat de laatste een deel van de weg.
// De rand van de schuif (±100) is REACH (60 %) van de weg, zodat een kleur nooit helemaal wit, zwart of grijs wordt.
// 0 geeft precies het origineel terug. De drie gaan in deze volgorde: Licht, Verzadiging, Temperatuur.
// Verander hier niets zonder de app (npm test, tools/parity).
import { OKLab } from './color';
import { step } from './colorTemperature';

/** Hoe ver Aanpassen het hele palet schuift: elk van −100 tot +100, 0 is het origineel. */
export interface PaletteAdjustment { light: number; saturation: number; temperature: number }

export type AdjustProperty = keyof PaletteAdjustment;
/** De drie, in de volgorde van de knoppen. */
export const ADJUST_PROPERTIES: AdjustProperty[] = ['light', 'saturation', 'temperature'];
export const ADJUST_RANGE = 100;
export const ADJUST_STEP = 5;
/** Hoe ver ±100 gaat: 60 % van de weg. */
export const REACH = 0.6;
/** Hoeveel Temperatuur één stap van ColorTemperature is. */
export const TEMPERATURE_PER_STEP = 20;

export const ZERO_ADJUSTMENT: PaletteAdjustment = Object.freeze({ light: 0, saturation: 0, temperature: 0 });

/** De waarde op de dichtstbijzijnde stap van 5, binnen het bereik (Swift rondt .5 van nul af). */
export function clampedAdjust(value: number): number {
  const q = value / ADJUST_STEP;
  const snapped = (q < 0 ? -Math.round(-q) : Math.round(q)) * ADJUST_STEP;
  return Math.min(ADJUST_RANGE, Math.max(-ADJUST_RANGE, snapped)) + 0; // + 0: geen −0
}

/** Een aanpassing met elke waarde op een stap en binnen het bereik. */
export function adjustment(light = 0, saturation = 0, temperature = 0): PaletteAdjustment {
  return { light: clampedAdjust(light), saturation: clampedAdjust(saturation), temperature: clampedAdjust(temperature) };
}

export const isZeroAdjustment = (a: PaletteAdjustment) => a.light === 0 && a.saturation === 0 && a.temperature === 0;

/** `hex` na `a`. */
export function adjusted(hex: string, a: PaletteAdjustment): string {
  if (isZeroAdjustment(a)) return hex;
  let color = OKLab.fromHex(hex);
  color = lighter(color, a.light);
  color = saturated(color, a.saturation);
  color = warmer(color, a.temperature);
  return color.hex;
}

/** Het palet na `a`. Vastgezette kleuren (`locked`) blijven; een kleur zonder vlag telt als vrij. */
export function adjustedPalette(hexes: string[], locked: boolean[], a: PaletteAdjustment): string[] {
  return hexes.map((hex, index) => (index < locked.length && locked[index] ? hex : adjusted(hex, a)));
}

/** Het deel van de weg dat een waarde gaat: ±100 is REACH. */
function part(value: number): number {
  return Math.abs(value) / ADJUST_RANGE * REACH;
}

function lighter(color: OKLab, value: number): OKLab {
  if (value === 0) return color;
  const target = value > 0 ? 1 : 0;
  return new OKLab(color.l + (target - color.l) * part(value), color.a, color.b);
}

function saturated(color: OKLab, value: number): OKLab {
  // Een grijs heeft geen tint om naartoe te groeien.
  if (value === 0 || !(color.chroma > 0.0001)) return color;
  const chroma = color.chroma;
  const target = value > 0 ? Math.max(chroma, maxChroma(color.l, color.hue)) : 0;
  const next = chroma + (target - chroma) * part(value);
  return new OKLab(color.l, color.a * (next / chroma), color.b * (next / chroma));
}

function warmer(color: OKLab, value: number): OKLab {
  if (value === 0) return color;
  const steps = Math.abs(value) / TEMPERATURE_PER_STEP;
  for (let k = 0; k < Math.trunc(steps); k++) color = step(color, value > 0);
  const rest = steps - Math.floor(steps);
  if (rest > 0) color = mix(color, step(color, value > 0), rest);
  return color;
}

/** OKLab.mix van de app: `t` van de weg naar `other`, in een rechte lijn. */
function mix(from: OKLab, other: OKLab, t: number): OKLab {
  return new OKLab(from.l + (other.l - from.l) * t, from.a + (other.a - from.a) * t, from.b + (other.b - from.b) * t);
}

/** De grootste chroma die sRGB heeft bij `lightness` en `hue`. */
export function maxChroma(lightness: number, hue: number): number {
  if (!(lightness > 0) || !(lightness < 1)) return 0;
  const angle = hue * Math.PI / 180;
  let low = 0, high = 0.5;
  for (let k = 0; k < 24; k++) {
    const mid = (low + high) / 2;
    if (new OKLab(lightness, mid * Math.cos(angle), mid * Math.sin(angle)).isInGamut) low = mid; else high = mid;
  }
  return low;
}
