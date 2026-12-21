// Gelezen rugtekst koppelen aan Discogs-resultaten, en overlap tussen foto's vinden.

// Grenzen voor de status van een plaat.
export const HERKEND = 0.75;
export const TWIJFEL = 0.45;

export function normaliseer(tekst) {
  return String(tekst ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\s*\(\d+\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/^the /, '')
    .trim();
}

function bigrammen(tekst) {
  const t = normaliseer(tekst).replace(/ /g, '');
  const lijst = [];
  for (let i = 0; i < t.length - 1; i++) lijst.push(t.slice(i, i + 2));
  return lijst;
}

// Dice-coëfficiënt op lettertweetallen: 1 is gelijk, 0 is niets gemeen.
export function gelijkenis(a, b) {
  const na = normaliseer(a);
  const nb = normaliseer(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ba = bigrammen(na);
  const bb = bigrammen(nb);
  if (!ba.length || !bb.length) return 0;
  const telling = new Map();
  for (const g of ba) telling.set(g, (telling.get(g) ?? 0) + 1);
  let gedeeld = 0;
  for (const g of bb) {
    const n = telling.get(g);
    if (n) {
      gedeeld++;
      telling.set(g, n - 1);
    }
  }
  return (2 * gedeeld) / (ba.length + bb.length);
}

// Discogs geeft de titel als "Artiest - Titel".
export function splitsDiscogsTitel(titel) {
  const s = String(titel ?? '');
  const i = s.indexOf(' - ');
  if (i < 0) return { artiest: '', titel: s.trim() };
  return { artiest: s.slice(0, i).replace(/\s*\(\d+\)$/, '').trim(), titel: s.slice(i + 3).trim() };
}

export function zelfdeCatno(a, b) {
  const na = normaliseer(a).replace(/ /g, '');
  const nb = normaliseer(b).replace(/ /g, '');
  return na.length >= 3 && na === nb;
}

// Hoe goed past een Discogs-resultaat bij wat er op de rug (of hoes) staat?
export function scoreKandidaat(gelezen, kandidaat) {
  const { artiest, titel } = splitsDiscogsTitel(kandidaat.title);
  const sa = gelezen.artiest ? gelijkenis(gelezen.artiest, artiest) : 0;
  const st = gelezen.titel ? gelijkenis(gelezen.titel, titel) : 0;
  const catno = zelfdeCatno(gelezen.catalogusnummer, kandidaat.catno);
  let score;
  if (gelezen.artiest && gelezen.titel) score = 0.5 * sa + 0.5 * st;
  else score = 0.6 * Math.max(sa, st);
  if (catno) score = Math.max(score, 0.5 + 0.5 * Math.max(sa, st));
  return Math.min(1, score);
}

export function statusVoor(score) {
  if (score >= HERKEND) return 'herkend';
  if (score >= TWIJFEL) return 'twijfel';
  return 'onbekend';
}

// Sorteert kandidaten op score; de beste staat vooraan.
export function rangschik(gelezen, kandidaten) {
  return kandidaten
    .map((k, i) => ({ kandidaat: k, score: scoreKandidaat(gelezen, k) - i * 0.002 }))
    .sort((a, b) => b.score - a.score);
}

function rugTekstVan(p) {
  return normaliseer(p.rugTekst || `${p.artiest ?? ''} ${p.titel ?? ''}`);
}

// Staan er in beide teksten getallen, en zijn die niet dezelfde? Dan is het een
// ander deel van een reeks ("Symfonie 4" tegenover "Symfonie 5").
export function anderGetal(a, b) {
  const getallen = (t) => [...new Set(normaliseer(t).match(/\d+/g) ?? [])].sort().join(' ');
  const ga = getallen(a);
  const gb = getallen(b);
  return !!ga && !!gb && ga !== gb;
}

// Geeft 'ja', 'nee' of 'leeg' (beide onleesbaar: past, maar bewijst niets).
function zelfdePlaat(oud, nieuw) {
  if (oud.discogsId && nieuw.discogsId) return oud.discogsId === nieuw.discogsId ? 'ja' : 'nee';
  const a = rugTekstVan(oud);
  const b = rugTekstVan(nieuw);
  if (!a && !b) return 'leeg';
  if (anderGetal(a, b)) return 'nee';
  return gelijkenis(a, b) >= 0.8 ? 'ja' : 'nee';
}

// Hoeveel ruggen aan het begin van een nieuwe foto staan al aan het eind van het vak?
// Die slaan we over, zodat een overlappende foto geen dubbele platen geeft.
// Er moet minstens één leesbare rug overeenkomen.
export function overlap(bestaande, nieuwe, max = 8) {
  const n = Math.min(max, bestaande.length, nieuwe.length);
  for (let k = n; k > 0; k--) {
    const staart = bestaande.slice(bestaande.length - k);
    let gelijk = true;
    let bewijs = false;
    for (let i = 0; i < k; i++) {
      const uitkomst = zelfdePlaat(staart[i], nieuwe[i]);
      if (uitkomst === 'nee') {
        gelijk = false;
        break;
      }
      if (uitkomst === 'ja') bewijs = true;
    }
    if (gelijk && bewijs) return k;
  }
  return 0;
}
