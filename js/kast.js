// De platenkast: vakken in rijen en kolommen, platen op volgorde per vak.

export const STANDAARD_KAST = { rijen: 4, kolommen: 4 };

// Kolommen zijn letters, rijen nummers (van boven naar beneden): "B3".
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

export function platenInVak(platen, id) {
  return platen.filter((p) => p.vakId === id).sort((a, b) => a.positie - b.positie);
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
