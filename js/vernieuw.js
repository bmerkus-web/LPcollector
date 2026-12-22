// Alleen de foto van een vak vernieuwen. De lijst is de waarheid: er komt niets
// bij, er gaat niets weg en de volgorde blijft. De foto bepaalt alleen waar elke
// plaat te zien is. Bewijs, van sterk naar zwak: de naam op de rug, dezelfde
// (mis)lezing als eerder, het rugbeeld, en anders de volgorde.
import { gelijkenis, anderGetal, zelfdeCatno } from './match.js';
import { lezingLeesbaar, plaatLeesbaar, ZELFDE } from './verhuis.js';
import { rugBox } from './scan.js';
import { lijktBeeld } from './rugbeeld.js';

const NAAM = 3;
const HALVE_NAAM = 1;
const ZELFDE_TEKST = 1.2;
const GEWOON = 0.2;
// Een andere titel gelezen: vaak een leesfout, dus liever koppelen dan overslaan.
const ANDERE_NAAM = -0.2;
const OVERSLAAN = 0.6;
// Wat de gebruiker heeft aangewezen, wint altijd.
const VAST = 1000;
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
// vast(i): het rugnummer dat voor plaat i al vaststaat (-1: niet te zien), of undefined.
export function legLangs(platen, lezingen, beeld = () => null, vast = () => undefined) {
  const n = platen.length;
  const m = lezingen.length;
  const score = platen.map((p, i) => lezingen.map((l, j) => {
    const s = past(p, l, beeld(i, j));
    if (vast(i) !== undefined) s.punten = vast(i) === j ? VAST : -VAST;
    return s;
  }));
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
  const grenzen = [-1, ...zeker.flatMap((z, i) => (z || vast(i) >= 0 ? [i] : [])), n];
  for (let g = 0; g + 1 < grenzen.length; g++) {
    const [a, b] = [grenzen[g], grenzen[g + 1]];
    if (b - a < 2) continue;
    // Een plaat waarvan vaststaat dat hij niet te zien is, telt niet mee.
    const stuk = plek.slice(a + 1, b).filter((_, k) => vast(a + 1 + k) !== -1);
    if (!stuk.length) continue;
    const gebruikt = stuk.filter((j) => j >= 0);
    // Aan de rand tellen ruggen buiten de platen niet mee: dat is de kast zelf.
    const van = a < 0 ? Math.min(...gebruikt) : plek[a] + 1;
    const tot = b === n ? Math.max(...gebruikt) + 1 : plek[b];
    if (stuk.length === gebruikt.length && tot - van === stuk.length) continue;
    for (let i = a + 1; i < b; i++) {
      if (vast(i) === -1) continue;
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
// vast: Map van plaat-id naar rugnummer (of -1) voor wat al is nagekeken.
// tabel: de vergeleken rugbeelden van een vorig voorstel, om opnieuw te gebruiken.
export function stelVoor(platen, ruggen, { oudeBeelden = new Map(), nieuweBeelden = [], vast = new Map(), tabel: oudeTabel } = {}) {
  // Wat uit de kast is, kan niet op de foto staan.
  const staat = platen.filter((p) => !p.eruit);
  const tabel = oudeTabel ?? staat.map((p) => ruggen.map((_, j) => lijktBeeld(oudeBeelden.get(p.id), nieuweBeelden[j])));
  const { plek, zeker, onzeker } = legLangs(staat, ruggen, (i, j) => tabel[i][j], (i) => vast.get(staat[i].id));
  const regel = new Map();
  staat.forEach((p, i) => regel.set(p.id, {
    plaat: p,
    rug: plek[i],
    box: plek[i] >= 0 ? rugBox(ruggen[plek[i]]) : null,
    onzeker: onzeker.has(i),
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
  return { regels, over: ruggen.map((_, j) => j).filter((j) => !gebruikt.has(j)), meting: { gemeten, raak }, tabel };
}

// De plaat een rug naar links (-1) of rechts (1) zetten. Geeft de nieuwe vaste
// plekken, of null als dat niet kan: buiten de foto, of voorbij een plaat die de
// gebruiker zelf heeft nagekeken. Andere vaste plekken in de weg vervallen.
export function verzet(voorstel, id, stap, aantalRuggen, vast, nagekeken) {
  const { regels } = voorstel;
  const k = regels.findIndex((r) => r.plaat.id === id);
  if (k < 0) return null;
  let naar = regels[k].rug + stap;
  if (regels[k].rug < 0) {
    const vorige = Math.max(-1, ...regels.slice(0, k).map((r) => r.rug));
    naar = stap < 0 ? vorige : vorige + 1;
  }
  if (naar < 0 || naar >= aantalRuggen) return null;
  const uit = new Map(vast);
  for (let i = 0; i < regels.length; i++) {
    const ander = regels[i].plaat.id;
    const j = vast.get(ander);
    if (i === k || j === undefined || j < 0) continue;
    if (i < k ? j < naar : j > naar) continue;
    if (nagekeken.has(ander)) return null;
    uit.delete(ander);
  }
  uit.set(id, naar);
  return uit;
}

// Het goedgekeurde voorstel overnemen: alleen de plek op de foto en het rugbeeld.
export function neemPlekken(voorstel, foto, ruggen, nieuweBeelden = []) {
  const veranderd = [];
  foto.ruggen = ruggen.map((r) => ({ ...r, plaatId: null }));
  for (const { plaat, rug, box, onzeker } of voorstel.regels) {
    if (!box) continue;
    plaat.fotoId = foto.id;
    plaat.rugBox = box;
    if (onzeker) plaat.plekOnzeker = true;
    else delete plaat.plekOnzeker;
    if (rug >= 0) {
      foto.ruggen[rug].plaatId = plaat.id;
      // Alleen een plek die klopt levert een vingerafdruk op om later op te vertrouwen.
      if (!onzeker && nieuweBeelden[rug]) plaat.rugBeeld = nieuweBeelden[rug];
    }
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
