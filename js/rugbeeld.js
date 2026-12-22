// Het beeld van een rug als vingerafdruk: hoe licht en donker van boven naar
// beneden wisselen. Beschadigingen, letters en vlakken blijven, het licht niet.
// Daarom telt alleen de verandering en niet de helderheid zelf.
// Uit een proef op echte foto's: genoeg als extra bewijs, te weinig als enig bewijs.
import { xOpHoogte } from './ruggen.js';

export const RIJEN = 64;
// Zoveel rijen mag het beeld op en neer schuiven (net iets anders gefotografeerd).
const SCHUIF = 6;
// Een bijna egale rug zegt niets: geen vingerafdruk.
const MIN_VERLOOP = 0.8;

// beeld: grijswaarden; rug en bereik in pixels van dit beeld. Geeft 64 hele getallen, of null.
export function vingerafdruk(beeld, breedte, hoogte, rug, bereik) {
  const lengte = bereik.onder - bereik.boven;
  if (!(lengte >= RIJEN) || !(rug.x_rechts - rug.x_links >= 3)) return null;
  const punt = (x, y) => {
    const kx = Math.max(0, Math.min(breedte - 1.001, x));
    const ky = Math.max(0, Math.min(hoogte - 1.001, y));
    const x0 = Math.floor(kx);
    const y0 = Math.floor(ky);
    const fx = kx - x0;
    const fy = ky - y0;
    const i = y0 * breedte + x0;
    return (beeld[i] * (1 - fx) + beeld[i + 1] * fx) * (1 - fy) + (beeld[i + breedte] * (1 - fx) + beeld[i + breedte + 1] * fx) * fy;
  };
  const licht = [];
  for (let k = 0; k < RIJEN; k++) {
    const y = bereik.boven + ((k + 0.5) / RIJEN) * lengte;
    let som = 0;
    for (let dy = -2; dy <= 2; dy++) {
      const yy = y + (dy * lengte) / RIJEN / 4;
      const l = xOpHoogte({ x: rug.x_links, helling: rug.helling_links ?? 0 }, yy, bereik.midden);
      const r = xOpHoogte({ x: rug.x_rechts, helling: rug.helling_rechts ?? 0 }, yy, bereik.midden);
      for (const d of [0.2, 0.5, 0.8]) som += punt(l + (r - l) * d, yy);
    }
    licht.push(som / 15);
  }
  // Licht vervagen en dan het verschil met de rij erboven.
  const glad = licht.map((v, k) => ((licht[k - 1] ?? v) * 0.32 + v + (licht[k + 1] ?? v) * 0.32) / 1.64);
  const verloop = glad.map((v, k) => (k ? v - glad[k - 1] : 0));
  const gem = verloop.reduce((a, v) => a + v, 0) / RIJEN;
  const spreiding = Math.sqrt(verloop.reduce((a, v) => a + (v - gem) ** 2, 0) / RIJEN);
  if (spreiding < MIN_VERLOOP) return null;
  return verloop.map((v) => Math.max(-127, Math.min(127, Math.round(((v - gem) / spreiding) * 20))));
}

// Hoe sterk twee vingerafdrukken op elkaar lijken: 1 is gelijk, rond 0,2 is toeval.
export function lijktBeeld(a, b) {
  if (!a || !b || a.length !== b.length) return null;
  const n = a.length;
  let beste = -1;
  for (let s = -SCHUIF; s <= SCHUIF; s++) {
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let k = Math.max(0, -s); k < Math.min(n, n - s); k++) {
      ab += a[k] * b[k + s];
      aa += a[k] * a[k];
      bb += b[k + s] * b[k + s];
    }
    if (aa && bb) beste = Math.max(beste, ab / Math.sqrt(aa * bb));
  }
  return beste;
}
