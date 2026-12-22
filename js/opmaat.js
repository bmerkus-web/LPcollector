// Het aantal platen en hun volgorde zijn bekend: verdeel precies zoveel ruggen
// over de foto, zonder gaten en zonder onmogelijk smalle stukjes. De grenzen vallen
// waar de foto een rand laat zien; herkende ruggen houden de rest op zijn plek.
import { vindPieken } from './ruggen.js';

// Hoe zwaar een afwijkende breedte telt tegenover de sterkte van een rand.
const BREEDTE = 0.5;
const RAND = 1;
// Een plaat mag zoveel keer de gemiddelde breedte zijn.
const SMALST = 0.3;
const BREEDST = 5;
// Hoe ver de buitenste grens mag schuiven, in gemiddelde ruggen, en wat dat kost.
const SPELING = 1.5;
const SCHUIVEN = 0.5;

// Alle plekken waar een grens kan vallen: elke piek, ook een zwakke, met zijn
// sterkte (0 tot 1), en daartussen gewone punten voor ruggen zonder zichtbare rand.
export function mogelijkeGrenzen({ profiel, hellingen }) {
  const n = profiel.length;
  const pieken = vindPieken(profiel, 3, 0.5);
  const uit = [];
  const stap = 3;
  const punt = (x, sterkte) => uit.push({ x, helling: hellingen[x], sterkte });
  let vorige = 0;
  for (const x of [...pieken, n - 1]) {
    for (let y = vorige + stap; y <= x - stap; y += stap) punt(y, 0);
    if (x < n - 1) {
      const buurt = Array.from(profiel.subarray(Math.max(0, x - 40), Math.min(n, x + 40))).sort((p, q) => p - q);
      const midden = buurt[buurt.length >> 1] || 1e-6;
      punt(x, Math.max(0, Math.min(1, Math.log(profiel[x] / midden) / Math.log(4))));
    }
    vorige = x;
  }
  return uit;
}

// aantal: hoeveel ruggen; grenzen: uit mogelijkeGrenzen; van en tot: waar de rij
// begint en eindigt; ankers: Map van volgnummer naar { x, gewicht, box }: die rug
// ligt op x, en met box precies daar.
// Geeft per rug { x_links, x_rechts, helling_links, helling_rechts, dubbel, deling }, of null.
// deling: de x waar een brede rug in tweeën te knippen is.
// dubbel: er lijken twee ruggen in te zitten, dus misschien mist er een plaat in de lijst.
export function verdeelOpMaat({ aantal, grenzen, van, tot, ankers = new Map(), breedte = BREEDTE }) {
  const gem = (tot - van) / aantal;
  if (!(gem > 0)) return null;
  const lijst = grenzen.filter((g) => g.x >= van - SPELING * gem && g.x <= tot + SPELING * gem).sort((a, b) => a.x - b.x);
  const m = lijst.length;
  if (m < aantal + 1) return null;
  const buiten = (x, doel) => (Math.abs(x - doel) / gem) * SCHUIVEN;
  let kost = lijst.map((g) => (Math.abs(g.x - van) <= SPELING * gem ? buiten(g.x, van) - RAND * g.sterkte : Infinity));
  const terug = [];
  for (let k = 0; k < aantal; k++) {
    const anker = ankers.get(k);
    const nieuw = new Array(m).fill(Infinity);
    const van_ = new Int32Array(m).fill(-1);
    let begin = 0;
    for (let b = 1; b < m; b++) {
      while (lijst[b].x - lijst[begin].x > BREEDST * gem) begin++;
      for (let a = begin; a < b; a++) {
        if (kost[a] === Infinity) continue;
        const w = (lijst[b].x - lijst[a].x) / gem;
        if (w < SMALST) break;
        let c = kost[a] + breedte * Math.log(w) ** 2 - RAND * lijst[b].sterkte;
        if (anker) {
          const mis = Math.max(lijst[a].x - anker.x, anker.x - lijst[b].x, 0) / gem;
          if (mis > 0) c += anker.gewicht * (1 + mis);
          // Ligt de hele rug vast, dan ook allebei zijn randen.
          if (anker.box) c += (anker.gewicht * (Math.abs(lijst[a].x - anker.box.x_links) + Math.abs(lijst[b].x - anker.box.x_rechts))) / gem;
        }
        if (c < nieuw[b]) {
          nieuw[b] = c;
          van_[b] = a;
        }
      }
    }
    terug.push(van_);
    kost = nieuw;
  }
  let eind = -1;
  let beste = Infinity;
  lijst.forEach((g, i) => {
    const c = Math.abs(g.x - tot) <= SPELING * gem ? kost[i] + buiten(g.x, tot) : Infinity;
    if (c < beste) { beste = c; eind = i; }
  });
  if (eind < 0) return null;
  const rij = [eind];
  for (let k = aantal - 1; k >= 0; k--) rij.unshift(terug[k][rij[0]]);
  return Array.from({ length: aantal }, (_, k) => {
    const a = lijst[rij[k]];
    const b = lijst[rij[k + 1]];
    // De sterkste rand midden in een brede rug: mogelijk staat daar nog een plaat.
    const midden = b.x - a.x > 1.2 * gem
      ? lijst.slice(rij[k] + 1, rij[k + 1]).filter((g) => g.sterkte > 0.1 && g.x - a.x > 0.35 * gem && b.x - g.x > 0.35 * gem)
        .sort((p, q) => q.sterkte - p.sterkte)[0]
      : null;
    return { x_links: a.x, x_rechts: b.x, helling_links: a.helling, helling_rechts: b.helling, dubbel: midden?.sterkte > 0.22, deling: midden?.x ?? null };
  });
}
