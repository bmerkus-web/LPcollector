// Inzoomen op een afbeelding: schaal s en verschuiving x, y in pixels, met de
// linkerbovenhoek van de afbeelding als draaipunt (transform-origin: 0 0).
// Punten (cx, cy) zijn gemeten vanaf de linkerbovenhoek van de niet-gezoomde afbeelding.

export const MAX_ZOOM = 5;
export const GEEN_ZOOM = Object.freeze({ s: 1, x: 0, y: 0 });
const tussen = (w, min, max) => Math.min(max, Math.max(min, w));

// Niet verder schuiven dan de randen: de afbeelding blijft haar eigen vak vullen.
export function begrens(z, { breed, hoog }) {
  if (z.s <= 1.001) return { ...GEEN_ZOOM };
  return { s: z.s, x: tussen(z.x, breed * (1 - z.s), 0), y: tussen(z.y, hoog * (1 - z.s), 0) };
}

// Knijpen: het punt dat bij het begin onder je vingers lag (van), komt onder je
// vingers nu (naar), op factor keer de schaal van het begin.
export function knijp(begin, van, naar, factor, maat) {
  const s = tussen(begin.s * factor, 1, MAX_ZOOM);
  const px = (van[0] - begin.x) / begin.s;
  const py = (van[1] - begin.y) / begin.s;
  return begrens({ s, x: naar[0] - s * px, y: naar[1] - s * py }, maat);
}

// Zoomen rond één punt (scrollwiel, dubbeltik).
export const zoomOm = (z, factor, punt, maat) => knijp(z, punt, punt, factor, maat);

// Slepen als je bent ingezoomd.
export const schuif = (z, dx, dy, maat) => begrens({ s: z.s, x: z.x + dx, y: z.y + dy }, maat);

// Dubbeltik: inzoomen op die plek, of terug naar het hele beeld.
export const dubbeltik = (z, punt, maat) => (z.s > 1 ? { ...GEEN_ZOOM } : zoomOm(z, 2.5, punt, maat));
