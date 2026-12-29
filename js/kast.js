// De platenkast: een lijst vakken met een eigen naam, platen op volgorde per vak.
// Vroeger was de kast een raster van rijen en kolommen; die vakken heten "B3" en
// hebben een id als "2-1".

// Oude rastervakken: kolommen zijn letters, rijen nummers (van boven naar beneden): "B3".
export function vakNaam(vakId) {
  const [rij, kolom] = String(vakId).split('-').map(Number);
  return `${String.fromCharCode(65 + kolom)}${rij + 1}`;
}

export function vakId(rij, kolom) {
  return `${rij}-${kolom}`;
}

export function alleVakken(kast) {
  const lijst = [];
  for (let r = 0; r < kast.rijen; r++) {
    for (let k = 0; k < kast.kolommen; k++) lijst.push(vakId(r, k));
  }
  return lijst;
}

// Een opgeslagen kast als lijst vakken. Een oud raster wordt een lijst met alle
// vakken, met de vlag uitRaster zodat ruimOp de lege kan weglaten.
export function kastVan(opgeslagen) {
  if (Array.isArray(opgeslagen?.vakken)) {
    return { vakken: opgeslagen.vakken.filter((v) => v?.id).map((v) => ({ id: String(v.id), naam: String(v.naam ?? ''), ...(v.soort === 'cd' ? { soort: 'cd' } : {}) })) };
  }
  if (opgeslagen?.rijen || opgeslagen?.kolommen) {
    const raster = { rijen: opgeslagen.rijen ?? 4, kolommen: opgeslagen.kolommen ?? 4 };
    return { vakken: alleVakken(raster).map((id) => ({ id, naam: vakNaam(id) })), uitRaster: true };
  }
  return { vakken: [] };
}

// De kast na het laden van de platen: elk vak waar een plaat in staat, bestaat.
// Uit een oud raster blijven alleen de vakken met platen over.
export function ruimOp(kast, platen) {
  const gebruikt = new Set(platen.map((p) => p.vakId).filter(Boolean));
  const vakken = kast.uitRaster ? kast.vakken.filter((v) => gebruikt.has(v.id)) : [...kast.vakken];
  const bekend = new Set(vakken.map((v) => v.id));
  for (const id of gebruikt) {
    if (bekend.has(id)) continue;
    vakken.push({ id, naam: /^\d+-\d+$/.test(id) ? vakNaam(id) : 'Vak' });
    bekend.add(id);
  }
  return { vakken };
}

export function naamVan(kast, id) {
  const vak = kast.vakken.find((v) => v.id === id);
  if (vak?.naam) return vak.naam;
  return /^\d+-\d+$/.test(String(id)) ? vakNaam(id) : 'Vak';
}

// Een voorstel voor de naam van een nieuw vak: "Vak 1", "Vak 2", …
export function voorstelNaam(kast) {
  const namen = new Set(kast.vakken.map((v) => v.naam.toLowerCase()));
  let n = kast.vakken.length + 1;
  while (namen.has(`vak ${n}`)) n++;
  return `Vak ${n}`;
}

// soort: 'lp' of 'cd'. Een vak zonder soort is LP.
export function nieuwVak(kast, id, naam, soort = 'lp') {
  return { vakken: [...kast.vakken, { id, naam: naam.trim() || voorstelNaam(kast), ...(soort === 'cd' ? { soort: 'cd' } : {}) }] };
}

export function soortVan(kast, id) {
  return kast.vakken.find((v) => v.id === id)?.soort === 'cd' ? 'cd' : 'lp';
}

export function zetSoort(kast, id, soort) {
  return {
    vakken: kast.vakken.map((v) => {
      if (v.id !== id) return v;
      const { soort: _oud, ...rest } = v;
      return soort === 'cd' ? { ...rest, soort: 'cd' } : rest;
    }),
  };
}

// LP of CD: wat Discogs over de uitgave zegt, anders de soort van het vak.
export function formaatVan(plaat, kast) {
  return plaat.formaat ?? soortVan(kast, plaat.vakId);
}

// Staan er zowel LP's als cd's in de collectie? Alleen dan zijn labels nuttig.
export function gemengd(platen, kast) {
  let lp = false;
  let cd = false;
  for (const p of platen) {
    if (formaatVan(p, kast) === 'cd') cd = true;
    else lp = true;
    if (lp && cd) return true;
  }
  return false;
}

export function hernoemVak(kast, id, naam) {
  const schoon = naam.trim();
  if (!schoon) return kast;
  return { vakken: kast.vakken.map((v) => (v.id === id ? { ...v, naam: schoon } : v)) };
}

export function zonderVak(kast, id) {
  return { vakken: kast.vakken.filter((v) => v.id !== id) };
}

// Alle platen van een vak achteraan in een ander vak zetten, op hun volgorde.
// Ook wat niet gezien was, verhuist mee. Geeft de veranderde platen terug.
export function verhuisVak(platen, vanId, naarId) {
  const mee = platen.filter((p) => p.vakId === vanId).sort((a, b) => a.positie - b.positie);
  let positie = volgendePositie(platen, naarId);
  for (const p of mee) {
    p.vakId = naarId;
    p.positie = positie++;
  }
  return mee;
}

// De platen die in het vak staan, op volgorde. Wat bij de laatste scan niet
// meer gezien is, staat er niet (meer) in.
export function platenInVak(platen, id) {
  return platen.filter((p) => p.vakId === id && !p.nietGezien).sort((a, b) => a.positie - b.positie);
}

export function volgendePositie(platen, id) {
  const inVak = platen.filter((p) => p.vakId === id);
  return inVak.length ? Math.max(...inVak.map((p) => p.positie)) + 1 : 0;
}

// Waar staat een plaat in zijn vak? fractie 0 is helemaal links, 1 helemaal rechts.
export function plekInVak(plaat, platen) {
  const inVak = platenInVak(platen, plaat.vakId);
  const index = inVak.findIndex((p) => p.id === plaat.id);
  const totaal = inVak.length;
  const fractie = totaal > 1 ? index / (totaal - 1) : 0.5;
  return { index, totaal, fractie };
}

// Een plaat een plek opschuiven binnen zijn vak (richting -1 of +1).
export function verschuif(platen, plaat, richting) {
  const inVak = platenInVak(platen, plaat.vakId);
  const i = inVak.findIndex((p) => p.id === plaat.id);
  const j = i + richting;
  if (i < 0 || j < 0 || j >= inVak.length) return [];
  const ander = inVak[j];
  const a = plaat.positie;
  plaat.positie = ander.positie;
  ander.positie = a;
  return [plaat, ander];
}

// Een plaat neerzetten in een vak, vóór of na een andere plaat (doelId), of
// achteraan als er geen doel is. De oude plek op de foto klopt dan niet meer.
// Geeft de platen terug die veranderd zijn.
export function plaatsIn(platen, plaat, vakId, doelId, kant = 'na') {
  const rij = platenInVak(platen, vakId).filter((p) => p.id !== plaat.id);
  let i = doelId ? rij.findIndex((p) => p.id === doelId) : -1;
  if (i < 0) i = rij.length;
  else if (kant === 'na') i += 1;
  rij.splice(i, 0, plaat);
  plaat.vakId = vakId;
  delete plaat.rugBox;
  delete plaat.fotoId;
  delete plaat.plekOnzeker;
  delete plaat.plekVast;
  plaat.eruit = null;
  plaat.nietGezien = false;
  rij.forEach((p, n) => { p.positie = n; });
  return rij;
}

// Zoveel van de breedte van een buur gaat naar een ingevoegde plaat: van elke
// buur een vijfde als er aan beide kanten een buur op de foto staat, anders een kwart.
const AANDEEL_BEIDE = 0.2;
const AANDEEL_ENKEL = 0.25;

// Geeft een ingevoegde plaat een plek op de foto, tussen zijn buren, door die een
// klein beetje smaller te maken. Zonder buur op de foto blijft hij zonder plek.
function knijpIn(nieuw, links, rechts) {
  const heeft = (p) => (p?.rugBox && p.fotoId ? p : null);
  let l = heeft(links);
  let r = heeft(rechts);
  if (l && r && l.fotoId !== r.fotoId) r = null;
  if (!l && !r) return;
  const breed = (p) => p.rugBox.x_rechts - p.rugBox.x_links;
  const box = {};
  if (l && r) {
    l.rugBox.x_rechts -= breed(l) * AANDEEL_BEIDE;
    r.rugBox.x_links += breed(r) * AANDEEL_BEIDE;
    box.x_links = l.rugBox.x_rechts;
    box.x_rechts = r.rugBox.x_links;
  } else if (l) {
    const oud = l.rugBox.x_rechts;
    l.rugBox.x_rechts -= breed(l) * AANDEEL_ENKEL;
    box.x_links = l.rugBox.x_rechts;
    box.x_rechts = oud;
  } else {
    const oud = r.rugBox.x_links;
    r.rugBox.x_links += breed(r) * AANDEEL_ENKEL;
    box.x_links = oud;
    box.x_rechts = r.rugBox.x_links;
  }
  const hl = l?.rugBox.helling_rechts ?? r?.rugBox.helling_links;
  const hr = r?.rugBox.helling_links ?? l?.rugBox.helling_rechts;
  if (hl !== undefined) {
    box.helling_links = hl;
    box.helling_rechts = hr;
  }
  nieuw.rugBox = box;
  nieuw.fotoId = (l ?? r).fotoId;
}

// Een lege plaat invoegen, vóór of na een andere plaat (doelId), voor een plaat
// die op de foto ontbrak. Geeft de nieuwe plaat en alle platen met een andere plek terug.
export function voegLegeIn(platen, vakId, doelId, kant, id, nu = Date.now()) {
  const nieuw = { id, vakId, positie: 0, artiest: '', titel: '', status: 'onbekend', toegevoegd: nu };
  const veranderd = plaatsIn(platen, nieuw, vakId, doelId, kant);
  const i = veranderd.indexOf(nieuw);
  knijpIn(nieuw, veranderd[i - 1], veranderd[i + 1]);
  return { nieuw, veranderd };
}
