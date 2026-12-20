// Zoeken in de eigen collectie op tekst, genre en decennium.
import { normaliseer } from './match.js';

export function decennium(jaar) {
  const j = Number(jaar);
  return j > 1000 ? Math.floor(j / 10) * 10 : null;
}

function zoektekst(p) {
  return normaliseer(
    [p.artiest, p.titel, p.label, p.catno, p.jaar, ...(p.genres ?? []), ...(p.stijlen ?? []), p.rugTekst].join(' '),
  );
}

export function zoek(platen, { tekst = '', genre = '', decennium: dec = null } = {}) {
  const termen = normaliseer(tekst).split(' ').filter(Boolean);
  return platen.filter((p) => {
    if (genre && !(p.genres ?? []).includes(genre) && !(p.stijlen ?? []).includes(genre)) return false;
    if (dec && decennium(p.jaar) !== dec) return false;
    if (!termen.length) return true;
    const t = zoektekst(p);
    return termen.every((term) => t.includes(term));
  });
}

// Genres en decennia die in de collectie voorkomen, de meest voorkomende eerst.
export function facetten(platen) {
  const genres = new Map();
  const decennia = new Map();
  for (const p of platen) {
    for (const g of p.genres ?? []) genres.set(g, (genres.get(g) ?? 0) + 1);
    const d = decennium(p.jaar);
    if (d) decennia.set(d, (decennia.get(d) ?? 0) + 1);
  }
  return {
    genres: [...genres.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g),
    decennia: [...decennia.keys()].sort((a, b) => a - b),
  };
}
