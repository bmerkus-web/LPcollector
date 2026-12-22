// Alleen de foto van een vak vernieuwen. De lijst is de waarheid: er komt niets
// bij, er gaat niets weg en de volgorde blijft. De foto bepaalt alleen waar elke
// plaat te zien is. Bewijs, van sterk naar zwak: de naam op de rug, dezelfde
// (mis)lezing als eerder, het rugbeeld, en anders de volgorde.
import { gelijkenis, anderGetal, zelfdeCatno } from './match.js';
import { lezingLeesbaar, plaatLeesbaar, ZELFDE } from './verhuis.js';
import { rugBox } from './scan.js';
import { lijktBeeld } from './rugbeeld.js';
import { verdeelOpMaat } from './opmaat.js';

const NAAM = 3;
const HALVE_NAAM = 1;
const ZELFDE_TEKST = 1.2;
const GEWOON = 0.2;
// Een andere titel gelezen: vaak een leesfout, dus liever koppelen dan overslaan.
const ANDERE_NAAM = -0.2;
const OVERSLAAN = 0.6;
// Hoe stevig een herkende rug zijn plaat op zijn plek houdt bij het verdelen.
// Wat de gebruiker heeft bevestigd, wint altijd.
const ANKER_NAAM = 3;
const ANKER_BEELD = 2;
export const ANKER_VAST = 1000;
// Aan de rand van de foto staat vaak de zijkant van de kast of een halve rug.
const OVERSLAAN_RAND = 0.3;
// Zo hoog scoort toeval bij het rugbeeld; alles erboven is bewijs.
const BEELD_TOEVAL = 0.35;
const BEELD_ZEKER = 0.65;
// Meer platen dan dit buiten de rand van de foto: die staan er niet op.
const RAND_PLATEN = 3;

function naamGelijkenis(p, l) {
  const pa = p.artiest || p.gelezen?.artiest || '';
  const pt = p.titel || p.gelezen?.titel || '';
  if (anderGetal(`${pa} ${pt}`, `${l.artiest} ${l.titel}`)) return 0;
  if (pt && l.titel) {
    const st = gelijkenis(pt, l.titel);
    return pa && l.artiest ? (st + gelijkenis(pa, l.artiest)) / 2 : st * 0.85;
  }
  return pa && l.artiest ? gelijkenis(pa, l.artiest) * 0.7 : 0;
}

// Hoe goed past deze rug bij deze plaat? Geeft { punten, naam (zeker dezelfde) }.
export function past(plaat, lezing, beeld = null) {
  const extra = beeld == null ? 0 : beeld - BEELD_TOEVAL;
  let punten = GEWOON;
  let naam = false;
  if (lezingLeesbaar(lezing) && plaatLeesbaar(plaat)) {
    const s = naamGelijkenis(plaat, lezing);
    naam = s >= ZELFDE || (s >= 0.5 && zelfdeCatno(plaat.catno, lezing.catalogusnummer));
    punten = naam ? NAAM : s >= 0.6 ? HALVE_NAAM : ANDERE_NAAM;
  }
  // Dezelfde rug weer net zo gelezen, ook als die lezing toen niet klopte.
  const a = plaat.rugTekst ?? '';
  const b = lezing.tekst ?? '';
  if (!naam && a.length >= 6 && b.length >= 6 && !anderGetal(a, b) && gelijkenis(a, b) >= ZELFDE) punten = Math.max(punten, ZELFDE_TEKST);
  return { punten: punten + extra, naam };
}

// Legt de platen (op volgorde) langs de ruggen (van links naar rechts), zonder te
// kruisen. Geeft per plaat het rugnummer of -1, en welke platen onzeker staan.
export function legLangs(platen, lezingen, beeld = () => null) {
  const n = platen.length;
  const m = lezingen.length;
  const score = platen.map((p, i) => lezingen.map((l, j) => past(p, l, beeld(i, j))));
  const F = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const T = Array.from({ length: n + 1 }, () => new Int8Array(m + 1));
  const kost = (i) => (i === 0 || i === n ? OVERSLAAN_RAND : OVERSLAAN);
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      if (!i && !j) continue;
      const samen = i && j ? F[i - 1][j - 1] + score[i - 1][j - 1].punten : -Infinity;
      const zonderRug = i ? F[i - 1][j] - OVERSLAAN : -Infinity;
      const zonderPlaat = j ? F[i][j - 1] - kost(i) : -Infinity;
      F[i][j] = Math.max(samen, zonderRug, zonderPlaat);
      T[i][j] = F[i][j] === samen ? 0 : F[i][j] === zonderRug ? 1 : 2;
    }
  }
  const plek = new Array(n).fill(-1);
  for (let i = n, j = m; i || j;) {
    if (T[i][j] === 0) plek[--i] = --j;
    else if (T[i][j] === 1) i--;
    else j--;
  }
  // Tussen twee zekere platen klopt het aantal, of er is een rug te veel of te
  // weinig. In dat laatste geval is niet zeker welke; alleen dat stukje is onzeker.
  const zeker = plek.map((j, i) => j >= 0 && score[i][j].naam);
  const onzeker = new Set();
  const grenzen = [-1, ...zeker.flatMap((z, i) => (z ? [i] : [])), n];
  for (let g = 0; g + 1 < grenzen.length; g++) {
    const [a, b] = [grenzen[g], grenzen[g + 1]];
    if (b - a < 2) continue;
    const stuk = plek.slice(a + 1, b);
    const gebruikt = stuk.filter((j) => j >= 0);
    // Aan de rand tellen ruggen buiten de platen niet mee: dat is de kast zelf.
    const van = a < 0 ? Math.min(...gebruikt) : plek[a] + 1;
    const tot = b === n ? Math.max(...gebruikt) + 1 : plek[b];
    if (stuk.length === gebruikt.length && tot - van === stuk.length) continue;
    for (let i = a + 1; i < b; i++) {
      const s = plek[i] >= 0 ? beeld(i, plek[i]) : null;
      if (s == null || s < BEELD_ZEKER) onzeker.add(i);
    }
  }
  return { plek, zeker, onzeker };
}

// Een strook tussen twee ruggen voor platen die de foto niet los laat zien.
function verdeel(links, rechts, aantal) {
  const breed = (b) => b.x_rechts - b.x_links;
  const deel = links && rechts ? 0.2 : 0.25;
  const van = links ? links.x_rechts - breed(links) * deel : rechts.x_links;
  const tot = rechts ? rechts.x_links + breed(rechts) * deel : links.x_rechts;
  if (links) links.x_rechts = van;
  if (rechts) rechts.x_links = tot;
  const h0 = links?.helling_rechts ?? rechts?.helling_links;
  const h1 = rechts?.helling_links ?? links?.helling_rechts;
  return Array.from({ length: aantal }, (_, k) => {
    const box = { x_links: van + ((tot - van) * k) / aantal, x_rechts: van + ((tot - van) * (k + 1)) / aantal };
    if (h0 !== undefined) {
      box.helling_links = h0;
      box.helling_rechts = h1;
    }
    return box;
  });
}

// Het voorstel: per plaat { plaat, box, onzeker, rug }. Verandert nog niets.
// platen: het vak op volgorde. oudeBeelden: Map van plaat-id naar vingerafdruk.
// nieuweBeelden: per rug een vingerafdruk. Een plaat met box null staat niet op de foto.
export function stelVoor(platen, ruggen, { oudeBeelden = new Map(), nieuweBeelden = [] } = {}) {
  // Wat uit de kast is, kan niet op de foto staan.
  const staat = platen.filter((p) => !p.eruit);
  const tabel = staat.map((p) => ruggen.map((_, j) => lijktBeeld(oudeBeelden.get(p.id), nieuweBeelden[j])));
  const { plek, zeker, onzeker } = legLangs(staat, ruggen, (i, j) => tabel[i][j]);
  const regel = new Map();
  staat.forEach((p, i) => regel.set(p.id, {
    plaat: p,
    rug: plek[i],
    box: plek[i] >= 0 ? rugBox(ruggen[plek[i]]) : null,
    onzeker: onzeker.has(i),
    anker: zeker[i] ? ANKER_NAAM : plek[i] >= 0 && tabel[i][plek[i]] >= BEELD_ZEKER ? ANKER_BEELD : 0,
  }));
  const regels = platen.map((p) => regel.get(p.id) ?? { plaat: p, rug: -1, box: null, onzeker: false });
  for (let i = 0; i < regels.length; i++) {
    if (regels[i].rug >= 0) continue;
    let e = i;
    while (e < regels.length && regels[e].rug < 0) e++;
    const links = regels[i - 1]?.box ?? null;
    const rechts = regels[e]?.box ?? null;
    const gat = regels.slice(i, e);
    const buiten = (!links || !rechts) && gat.filter((r) => !r.plaat.eruit).length > RAND_PLATEN;
    if ((links || rechts) && !buiten) verdeel(links, rechts, gat.length).forEach((box, k) => { gat[k].box = box; });
    else for (const r of gat) r.onzeker = false;
    i = e - 1;
  }
  // Meting: wijst het rugbeeld alleen, zonder tekst of volgorde, de goede rug aan?
  let gemeten = 0;
  let raak = 0;
  staat.forEach((p, i) => {
    const eigen = zeker[i] ? tabel[i][plek[i]] : null;
    if (eigen == null) return;
    gemeten++;
    if (tabel[i].every((s, j) => j === plek[i] || s == null || s < eigen)) raak++;
  });
  const gebruikt = new Set(plek);
  return { regels, over: ruggen.map((_, j) => j).filter((j) => !gebruikt.has(j)), meting: { gemeten, raak } };
}

const middenVan = (b) => (b.x_links + b.x_rechts) / 2;

// Een plek die de gebruiker heeft bepaald: precies deze rug.
export const vastOp = (box) => ({ x: middenVan(box), gewicht: ANKER_VAST, box: { x_links: box.x_links, x_rechts: box.x_rechts } });

// De ankers van een voorstel: Map van plaat-id naar { x, gewicht }.
// zonderVast: eerder bevestigde plekken niet meenemen, dus echt opnieuw beginnen.
export function ankersVan(regels, zonderVast = false) {
  const uit = new Map();
  for (const { plaat, box, anker } of regels) {
    if (!zonderVast && plaat.plekVast && plaat.rugBox) uit.set(plaat.id, vastOp(plaat.rugBox));
    else if (anker && box) uit.set(plaat.id, { x: middenVan(box), gewicht: anker });
  }
  return uit;
}

// De platen die op de foto staan precies over de rij verdelen: geen gaten en geen
// geperste ruggen. Geeft nieuwe regels; lukt het niet, dan de oude.
export function opMaat(regels, ruggen, grenzen, ankers) {
  const rij = regels.filter((r) => r.box && !r.plaat.eruit);
  if (!rij.length || !ruggen.length || !grenzen?.length) return regels;
  // De zijkant van de kast kan als brede rug gelezen zijn: die telt niet als begin of eind.
  const breed = ruggen.map((r) => r.x_rechts - r.x_links).sort((a, b) => a - b);
  const gewoon = ruggen.filter((r) => r.x_rechts - r.x_links <= 5 * breed[breed.length >> 1]);
  const delen = verdeelOpMaat({
    aantal: rij.length,
    grenzen,
    van: gewoon[0].x_links,
    tot: gewoon[gewoon.length - 1].x_rechts,
    ankers: new Map(rij.flatMap((r, k) => (ankers.has(r.plaat.id) ? [[k, ankers.get(r.plaat.id)]] : []))),
  });
  if (!delen) return regels;
  const nieuw = new Map(rij.map((r, k) => {
    const { dubbel, deling, ...box } = delen[k];
    return [r.plaat.id, { ...r, box, dubbel, deling, onzeker: dubbel && ankers.get(r.plaat.id)?.gewicht !== ANKER_VAST }];
  }));
  const uit = regels.map((r) => nieuw.get(r.plaat.id) ?? { ...r });
  // Uit de kast: een smal strookje tussen de buren, op de plek waar hij hoort.
  for (let i = 0; i < uit.length; i++) {
    if (!uit[i].plaat.eruit) continue;
    let e = i;
    while (e < uit.length && uit[e].plaat.eruit) e++;
    const links = uit[i - 1]?.box ?? null;
    const rechts = uit[e]?.box ?? null;
    if (links || rechts) verdeel(links, rechts, e - i).forEach((box, k) => { uit[i + k].box = box; });
    i = e - 1;
  }
  return uit;
}

// De plaat precies één rug naar links (-1) of rechts (1) zetten. Ligt hij nu over
// twee ruggen, dan kiest de pijl een van die twee; ligt de buur over twee ruggen,
// dan krijgt hij de dichtstbijzijnde. Geeft de nieuwe ankers, of null als dat niet
// kan: aan de rand, of als de buur is nagekeken. Ankers die daardoor aan de
// verkeerde kant liggen, vervallen.
export function verzet(regels, ankers, id, stap) {
  const rij = regels.filter((r) => r.box && !r.plaat.eruit);
  const k = rij.findIndex((r) => r.plaat.id === id);
  if (k < 0) return null;
  const links = (r) => ({ x_links: r.box.x_links, x_rechts: r.deling ?? r.box.x_rechts });
  const rechts = (r) => ({ x_links: r.deling ?? r.box.x_links, x_rechts: r.box.x_rechts });
  let box;
  if (rij[k].deling != null) box = stap < 0 ? links(rij[k]) : rechts(rij[k]);
  else if (rij[k + stap]) box = stap < 0 ? rechts(rij[k + stap]) : links(rij[k + stap]);
  else return null;
  const { x } = vastOp(box);
  const uit = new Map(ankers);
  for (let i = 0; i < rij.length; i++) {
    const anker = ankers.get(rij[i].plaat.id);
    if (i === k || !anker || (i < k ? anker.x < x : anker.x > x)) continue;
    if (anker.gewicht === ANKER_VAST) return null;
    uit.delete(rij[i].plaat.id);
  }
  uit.set(id, vastOp(box));
  return uit;
}

// Wat er gelezen is binnen een rug: de lezing van de strook die erin valt, liefst een leesbare.
function lezingIn(box, ruggen) {
  const erin = ruggen.filter((r) => middenVan(r) >= box.x_links && middenVan(r) < box.x_rechts);
  const r = erin.find(lezingLeesbaar) ?? erin.find((x) => x.tekst) ?? erin[0];
  return r ? { ...r } : { tekst: '', artiest: '', titel: '', catalogusnummer: '', leesbaarheid: 'onleesbaar' };
}

// Het goedgekeurde voorstel overnemen: alleen de plek op de foto verandert.
// foto.ruggen wordt één rug per plaat, zodat een volgende keer hierop verder kan.
export function neemPlekken(regels, foto, ruggen, ankers = new Map()) {
  const veranderd = [];
  foto.ruggen = [];
  for (const { plaat, box, onzeker } of regels) {
    if (!box) continue;
    plaat.fotoId = foto.id;
    plaat.rugBox = box;
    delete plaat.rugBeeld;
    if (onzeker) plaat.plekOnzeker = true;
    else delete plaat.plekOnzeker;
    if (ankers.get(plaat.id)?.gewicht === ANKER_VAST) plaat.plekVast = true;
    else delete plaat.plekVast;
    if (!plaat.eruit) foto.ruggen.push({ ...lezingIn(box, ruggen), ...box, plaatId: plaat.id });
    veranderd.push(plaat);
  }
  return veranderd;
}

// Staat de plaat nog precies op de rug die de foto zelf liet zien? Alleen dan hoort
// het beeld op die plek bij deze plaat; een tussengeschoven plaat heeft geen eigen beeld.
export function eigenRug(plaat, foto) {
  if (!plaat.rugBox || plaat.plekOnzeker || !foto?.bereik) return false;
  const r = foto.ruggen?.find((x) => x.plaatId === plaat.id);
  return !!r && r.x_links === plaat.rugBox.x_links && r.x_rechts === plaat.rugBox.x_rechts;
}
