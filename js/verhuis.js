// Een vak opnieuw scannen: welke ruggen zijn platen die we al kennen (op hun
// plek gebleven, binnen het vak verschoven of uit een ander vak verhuisd),
// welke zijn nieuw, en welke platen zagen we niet meer?
import { gelijkenis, zelfdeCatno } from './match.js';

export const ZELFDE = 0.8;

const artiestVan = (p) => p.artiest || p.gelezen?.artiest || '';
const titelVan = (p) => p.titel || p.gelezen?.titel || '';

// Leesbaar: er staat een artiest of titel bij.
export const plaatLeesbaar = (p) => !!(artiestVan(p) || titelVan(p));
export const lezingLeesbaar = (l) => !!(l.artiest || l.titel) && l.leesbaarheid !== 'onleesbaar';

// Hoe sterk lijkt een gelezen rug op een plaat die we al hebben? 0 tot 1.
export function lijktOp(plaat, lezing) {
  let score = 0;
  if (zelfdeCatno(plaat.catno || plaat.gelezen?.catalogusnummer, lezing.catalogusnummer)) score = 0.95;
  const pt = titelVan(plaat);
  const pa = artiestVan(plaat);
  if (pt && lezing.titel) {
    const st = gelijkenis(pt, lezing.titel);
    score = Math.max(score, pa && lezing.artiest ? (st + gelijkenis(pa, lezing.artiest)) / 2 : st * 0.85);
  } else if (pa && lezing.artiest && !pt && !lezing.titel) {
    score = Math.max(score, gelijkenis(pa, lezing.artiest) * 0.85);
  }
  // Dezelfde rug nog eens gelezen: de tekst is bijna gelijk.
  const a = plaat.rugTekst ?? '';
  const b = lezing.tekst ?? '';
  if (a.length >= 6 && b.length >= 6) score = Math.max(score, gelijkenis(a, b));
  return score;
}

// Paren met een score boven de grens, de sterkste eerst, elk maar één keer.
function besteParen(platen, lezingen, welke, bonus = () => 0) {
  const paren = [];
  for (const i of welke) {
    platen.forEach((p, j) => {
      const s = lijktOp(p, lezingen[i]);
      if (s >= ZELFDE) paren.push({ i, j, s: s + bonus(p) });
    });
  }
  paren.sort((x, y) => y.s - x.s);
  const genomenL = new Set();
  const genomenP = new Set();
  const uit = new Map();
  for (const { i, j } of paren) {
    if (genomenL.has(i) || genomenP.has(j)) continue;
    genomenL.add(i);
    genomenP.add(j);
    uit.set(i, j);
  }
  return uit;
}

// De langste reeks paren [i, j] waarin ook j oploopt (langste stijgende deelrij).
function opVolgorde(paren) {
  const lengte = paren.map(() => 1);
  const vorige = paren.map(() => -1);
  let beste = -1;
  for (let k = 0; k < paren.length; k++) {
    for (let m = 0; m < k; m++) {
      if (paren[m][1] < paren[k][1] && lengte[m] + 1 > lengte[k]) {
        lengte[k] = lengte[m] + 1;
        vorige[k] = m;
      }
    }
    if (beste < 0 || lengte[k] > lengte[beste]) beste = k;
  }
  const uit = [];
  for (let k = beste; k >= 0; k = vorige[k]) uit.unshift(paren[k]);
  return uit;
}

// oud: de platen in het vak, op volgorde. lezingen: de ruggen op de nieuwe foto,
// van links naar rechts. elders: platen in andere vakken (of niet gezien).
// Geeft per lezing { soort: 'zelfde' | 'verhuisd' | 'nieuw', plaat } en de platen
// uit het vak die niet meer gezien zijn.
export function vergelijkVak(oud, lezingen, elders = []) {
  const uitkomst = lezingen.map(() => ({ soort: 'nieuw', plaat: null }));
  const alle = lezingen.map((_, i) => i);

  // 1. Zeker dezelfde plaat, ook als hij binnen het vak verschoven is.
  const zeker = besteParen(oud, lezingen, alle);
  const gebruikt = new Set();
  for (const [i, j] of zeker) {
    uitkomst[i] = { soort: 'zelfde', plaat: oud[j] };
    gebruikt.add(j);
  }

  // 2. Tussen twee zekere platen: de rest op volgorde koppelen, zolang ze elkaar
  // niet tegenspreken (twee leesbare ruggen met een andere titel zijn twee platen).
  // Zo blijft een onleesbare plaat dezelfde plaat, ook als hij nu wel te lezen is.
  // Een plaat die binnen het vak verplaatst is, telt hier niet als anker: alleen
  // de langste reeks ankers die in dezelfde volgorde staan als eerst.
  const ankers = opVolgorde([...zeker.entries()].sort((x, y) => x[0] - y[0]));
  const grenzen = [[-1, -1], ...ankers, [lezingen.length, oud.length]];
  for (let g = 0; g + 1 < grenzen.length; g++) {
    const [i0, j0] = grenzen[g];
    const [i1, j1] = grenzen[g + 1];
    const vrijL = [];
    for (let i = i0 + 1; i < i1; i++) if (uitkomst[i].soort === 'nieuw') vrijL.push(i);
    const vrijP = [];
    for (let j = j0 + 1; j < j1; j++) if (!gebruikt.has(j)) vrijP.push(j);
    let a = 0;
    let b = 0;
    while (a < vrijL.length && b < vrijP.length) {
      const l = lezingen[vrijL[a]];
      const p = oud[vrijP[b]];
      if (lezingLeesbaar(l) && plaatLeesbaar(p)) {
        // Beide leesbaar en toch anders: de lezing is een nieuwe plaat, of de plaat is weg.
        // Wie van de twee? Kijk of de lezing verderop nog past.
        if (vrijP.length - b > vrijL.length - a) b++;
        else a++;
        continue;
      }
      uitkomst[vrijL[a]] = { soort: 'zelfde', plaat: p };
      gebruikt.add(vrijP[b]);
      a++;
      b++;
    }
  }

  // 2b. Wat dan nog over is (bv. naast een plaat die binnen het vak verhuisd is):
  // nog één keer op volgorde koppelen, met dezelfde regel.
  {
    const vrijL = alle.filter((i) => uitkomst[i].soort === 'nieuw');
    const vrijP = oud.map((_, j) => j).filter((j) => !gebruikt.has(j));
    let a = 0;
    let b = 0;
    while (a < vrijL.length && b < vrijP.length) {
      if (lezingLeesbaar(lezingen[vrijL[a]]) && plaatLeesbaar(oud[vrijP[b]])) {
        if (vrijP.length - b > vrijL.length - a) b++;
        else a++;
        continue;
      }
      uitkomst[vrijL[a]] = { soort: 'zelfde', plaat: oud[vrijP[b]] };
      gebruikt.add(vrijP[b]);
      a++;
      b++;
    }
  }

  // 3. Leesbare ruggen die nog over zijn: misschien een plaat uit een ander vak.
  // Platen die toch al niet gezien of uit de kast waren, gaan voor.
  const over = alle.filter((i) => uitkomst[i].soort === 'nieuw' && lezingLeesbaar(lezingen[i]));
  const verhuisd = besteParen(elders, lezingen, over, (p) => (p.nietGezien || p.eruit ? 0.05 : 0));
  for (const [i, j] of verhuisd) uitkomst[i] = { soort: 'verhuisd', plaat: elders[j] };

  const nietGezien = oud.filter((_, j) => !gebruikt.has(j));
  return { uitkomst, nietGezien };
}

// Ruggen die bij een gewone extra foto uit een ander vak blijken te komen.
export function zoekVerhuisd(lezingen, elders) {
  const welke = lezingen.map((l, i) => i).filter((i) => lezingLeesbaar(lezingen[i]));
  const paren = besteParen(elders, lezingen, welke, (p) => (p.nietGezien || p.eruit ? 0.05 : 0));
  return new Map([...paren].map(([i, j]) => [i, elders[j]]));
}
