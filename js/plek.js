// Een extra foto van een vak: welke ruggen zijn platen die er al staan?
// Leesbare ruggen die overeenkomen zijn ankers. Daaruit volgt hoe de x-plek op
// de oude foto vertaalt naar de nieuwe (schaal en verschuiving). Een onleesbare
// rug op de verwachte plek, tussen de ankers, is dan dezelfde plaat.
import { gelijkenis, anderGetal } from './match.js';
import { lijktOp, lezingLeesbaar, plaatLeesbaar, ZELFDE } from './verhuis.js';

// Zo weinig ankers per oude foto is nog te weinig om een lijn op te vertrouwen.
export const MIN_ANKERS = 3;
// Een anker mag zo ver (in rugbreedtes) van de lijn af zitten.
const ANKER_AFWIJKING = 0.6;
// Een plaat zonder tekst mag zo ver van zijn verwachte plek af zitten.
const PLEK_AFWIJKING = 0.5;
// De schaal tussen twee foto's van hetzelfde vak blijft in deze buurt.
const SCHAAL = [0.6, 1.6];
// Het beste paar moet zo veel beter scoren dan elk ander paar met dezelfde plaat of rug.
const MARGE = 0.05;

const midden = (b) => (b.x_links + b.x_rechts) / 2;
const breedte = (b) => b.x_rechts - b.x_links;

// Spreken plaat en lezing elkaar tegen? Leeg tegenover tekst telt niet.
function tegenspraak(plaat, lezing) {
  if (lezingLeesbaar(lezing) && plaatLeesbaar(plaat)) return lijktOp(plaat, lezing) < 0.5;
  const a = plaat.rugTekst ?? '';
  const b = lezing.tekst ?? '';
  if (a.length >= 6 && b.length >= 6) return gelijkenis(a, b) < 0.4;
  return false;
}

// Is dit een anker: beide kanten leesbaar en duidelijk dezelfde?
function isAnker(plaat, lezing) {
  const leesbaar = lezingLeesbaar(lezing) || (lezing.tekst ?? '').length >= 6;
  const naamVan = (p) => `${p.artiest ?? ''} ${p.titel ?? ''} ${p.rugTekst ?? ''}`;
  const naamLezing = `${lezing.artiest ?? ''} ${lezing.titel ?? ''} ${lezing.tekst ?? ''}`;
  return leesbaar && !anderGetal(naamVan(plaat), naamLezing) && lijktOp(plaat, lezing) >= ZELFDE;
}

// De langste rij ankers die op beide foto's van links naar rechts loopt.
function langsteRij(paren) {
  const lijst = [...paren].sort((a, b) => a.px - b.px || a.nx - b.nx);
  const lengte = lijst.map(() => 1);
  const voor = lijst.map(() => -1);
  let beste = -1;
  lijst.forEach((p, i) => {
    for (let j = 0; j < i; j++) {
      if (lijst[j].px < p.px && lijst[j].nx < p.nx && lengte[j] + 1 > lengte[i]) {
        lengte[i] = lengte[j] + 1;
        voor[i] = j;
      }
    }
    if (beste < 0 || lengte[i] > lengte[beste]) beste = i;
  });
  const rij = [];
  for (let i = beste; i >= 0; i = voor[i]) rij.unshift(lijst[i]);
  return rij;
}

// Kleinste kwadraten: nieuw = schaal * oud + verschuiving.
function pasLijn(rij) {
  const n = rij.length;
  const mx = rij.reduce((s, p) => s + p.px, 0) / n;
  const my = rij.reduce((s, p) => s + p.nx, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const p of rij) {
    sxx += (p.px - mx) ** 2;
    sxy += (p.px - mx) * (p.nx - my);
  }
  if (sxx === 0) return null;
  const schaal = sxy / sxx;
  return { schaal, verschuiving: my - schaal * mx };
}

// Houdt de ankers over die op de lijn liggen; de slechtste valt telkens af.
function betrouwbaar(rij) {
  let rest = rij;
  while (rest.length >= MIN_ANKERS) {
    const lijn = pasLijn(rest);
    if (!lijn || lijn.schaal < SCHAAL[0] || lijn.schaal > SCHAAL[1]) return null;
    const fout = rest.map((p) => Math.abs(lijn.schaal * p.px + lijn.verschuiving - p.nx) / p.breedte);
    const ergste = Math.max(...fout);
    if (ergste <= ANKER_AFWIJKING) return { rest, lijn };
    rest = rest.filter((_, i) => i !== fout.indexOf(ergste));
  }
  return null;
}

// Koppelt ruggen van een nieuwe foto aan platen die al in het vak staan.
// bestaande: platen van het vak op volgorde; ruggen: wat de foto liet zien
// (met x_links en x_rechts); lezingen: per rug wat er gelezen is.
// Geeft een Map van rugnummer naar plaat; leeg als er te weinig houvast is.
export function koppelOpPlek(bestaande, ruggen, lezingen) {
  const uitkomst = new Map();
  const perFoto = new Map();
  for (const p of bestaande) {
    if (!p.rugBox || !p.fotoId) continue;
    if (!perFoto.has(p.fotoId)) perFoto.set(p.fotoId, []);
    perFoto.get(p.fotoId).push(p);
  }
  const vergeven = new Set();
  for (const platen of perFoto.values()) {
    const score = platen.map((p) => ruggen.map((r, i) => (vergeven.has(i) ? 0 : lijktOp(p, lezingen[i]))));
    const paren = [];
    platen.forEach((p, a) => {
      ruggen.forEach((r, i) => {
        if (vergeven.has(i) || !isAnker(p, lezingen[i])) return;
        // Alleen als dit paar duidelijk het beste is voor beide kanten; anders
        // lijken platen uit een reeks (deel 1, deel 2) op elkaar en schuift de lijn.
        const s = score[a][i];
        const anderP = Math.max(0, ...score[a].filter((_, j) => j !== i));
        const anderR = Math.max(0, ...score.map((rij, b) => (b === a ? 0 : rij[i])));
        if (s - Math.max(anderP, anderR) < MARGE) return;
        paren.push({ plaat: p, i, px: midden(p.rugBox), nx: midden(r), breedte: breedte(r) });
      });
    });
    const goed = betrouwbaar(langsteRij(paren));
    if (!goed) continue;
    const { rest: ankers, lijn } = goed;
    const gekoppeld = new Map(ankers.map((a) => [a.i, a.plaat]));
    const gebruikt = new Set(ankers.map((a) => a.plaat));
    // Alleen tussen de ankers (plus een rugbreedte); verder weg wordt de lijn te onzeker.
    const eerste = Math.min(...ankers.map((a) => a.nx));
    const laatste = Math.max(...ankers.map((a) => a.nx));
    const voorstel = [];
    for (const p of platen) {
      if (gebruikt.has(p)) continue;
      const verwacht = lijn.schaal * midden(p.rugBox) + lijn.verschuiving;
      ruggen.forEach((r, i) => {
        if (gekoppeld.has(i) || vergeven.has(i)) return;
        const w = breedte(r);
        if (midden(r) < eerste - w || midden(r) > laatste + w) return;
        const afstand = Math.abs(midden(r) - verwacht);
        if (afstand > PLEK_AFWIJKING * w || tegenspraak(p, lezingen[i])) return;
        voorstel.push({ plaat: p, i, afstand, px: midden(p.rugBox), nx: midden(r) });
      });
    }
    // Dichtstbijzijnde eerst, één plaat per rug, en de volgorde mag niet kruisen.
    voorstel.sort((a, b) => a.afstand - b.afstand);
    const vast = ankers.map((a) => ({ px: a.px, nx: a.nx }));
    for (const v of voorstel) {
      if (gekoppeld.has(v.i) || gebruikt.has(v.plaat)) continue;
      if (vast.some((o) => (o.px - v.px) * (o.nx - v.nx) <= 0)) continue;
      gekoppeld.set(v.i, v.plaat);
      gebruikt.add(v.plaat);
      vast.push({ px: v.px, nx: v.nx });
    }
    for (const [i, p] of gekoppeld) {
      uitkomst.set(i, p);
      vergeven.add(i);
    }
  }
  return uitkomst;
}
