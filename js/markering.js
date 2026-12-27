// Wat je van een plaat vindt: sterren (1–5), favoriet en het label Weg.
// Vroeger waren er ook houden, twijfel, bewaren en "niet nu"; die zijn opgegaan
// in deze drie.

// Oude markeringen omzetten: "weg" wordt het label, de rest vervalt.
// Geeft true als er iets veranderde.
export function markeringenBijwerken(p) {
  let veranderd = false;
  if (p.oordeel === 'weg' && !p.weg) {
    p.weg = p.beoordeeld ?? Date.now();
    veranderd = true;
  }
  for (const veld of ['oordeel', 'beoordeeld', 'stapel', 'nietNu']) {
    if (veld in p) {
      delete p[veld];
      veranderd = true;
    }
  }
  return veranderd;
}

// Hoe sterk een plaat de smaak bijstuurt, van -1 (minder van dit) tot 1 (meer).
const PER_STER = [0, -1, -0.5, 0, 0.6, 1];
export function gewichtVan(p) {
  if (p.weg) return -1;
  let w = PER_STER[p.rating ?? 0] ?? 0;
  if (p.favoriet) w = Math.max(w, 1);
  return w;
}

// Het label Weg aan of uit.
export function zetWeg(p, aan) {
  if (aan) p.weg = p.weg ?? Date.now();
  else delete p.weg;
  return p;
}
