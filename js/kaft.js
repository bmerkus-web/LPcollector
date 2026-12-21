// Hulpjes voor het bladeren door de kaften en het overzicht per vak.
import { platenInVak } from './kast.js';

// Hoeveel platen in een vak herkend zijn, en hoeveel niet. Zonder vak: de hele collectie.
export function telling(platen, vakId = null) {
  const t = { herkend: 0, twijfel: 0, onbekend: 0, bezig: 0, totaal: 0 };
  for (const p of platen) {
    if (vakId !== null && (p.vakId !== vakId || p.nietGezien)) continue;
    t.totaal++;
    t[p.status in t ? p.status : 'onbekend']++;
  }
  return t;
}

// De kaften in een vak, op volgorde; desgewenst alleen wat nog niet herkend is.
// behoud: platen die tijdens het filteren herkend zijn en dus niet ineens mogen verdwijnen.
export function kaftenInVak(platen, vakId, alleenOpen = false, behoud = new Set()) {
  const lijst = platenInVak(platen, vakId);
  if (!alleenOpen) return lijst;
  return lijst.filter((p) => p.status === 'twijfel' || p.status === 'onbekend' || behoud.has(p.id));
}

// Een vaste kleur per plaat voor een kaft zonder afbeelding: zelfde artiest, zelfde tint.
export function kaftKleur(tekst) {
  let h = 0;
  for (const c of String(tekst ?? '')) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return `hsl(${h % 360} 45% 32%)`;
}

// Stand van een kaft in de bak. d is de afstand tot de kaft vooraan, als
// kommagetal tijdens het slepen: negatief is al naar voren omgeslagen,
// positief staat er nog achter. null: niet tekenen.
export const ACHTER = 6;
export function kaftStand(d) {
  if (d <= -1.6 || d >= ACHTER + 1) return null;
  if (d < 0) {
    const t = -d;
    const slag = Math.min(1, t);
    return {
      // Kantelt om de onderrand naar je toe en zakt weg.
      draai: 4 - slag * 86,
      y: slag * 30 + Math.max(0, t - 1) * 90,
      z: slag * 40,
      licht: 1,
      zicht: t <= 1 ? 1 : Math.max(0, 1 - (t - 1) / 0.6),
    };
  }
  const a = Math.min(d, ACHTER);
  return {
    // Achter de voorste: iets naar achteren geleund, hoger en verder weg.
    draai: 4 + Math.min(d, 1) * 6,
    y: -a * 13,
    z: -a * 46,
    licht: 1 - Math.min(a, ACHTER) * 0.09,
    zicht: d <= ACHTER ? 1 : Math.max(0, ACHTER + 1 - d),
  };
}

// Waar je in de bak bent bij een plek x op de foto (gemeten op de middelste rij):
// het nummer van de rug, met de positie binnen de rug als breuk (-0,5 … 0,5).
export function plekOpFoto(boxen, x) {
  if (!boxen.length) return 0;
  for (let i = 0; i < boxen.length; i++) {
    const b = boxen[i];
    if (x < b.x_links) {
      // Voor de eerste of in een gat: de dichtstbijzijnde rand.
      if (i === 0) return 0;
      const vorige = boxen[i - 1];
      return x - vorige.x_rechts < b.x_links - x ? i - 1 : i;
    }
    if (x <= b.x_rechts) {
      const breed = Math.max(1, b.x_rechts - b.x_links);
      return i + (x - b.x_links) / breed - 0.5;
    }
  }
  return boxen.length - 1;
}

// Omgekeerd: het midden op de foto bij een (kommagetal) positie in de bak.
export function xOpFoto(boxen, f) {
  if (!boxen.length) return 0;
  const midden = (b) => (b.x_links + b.x_rechts) / 2;
  const i = Math.max(0, Math.min(boxen.length - 1, Math.floor(f)));
  const j = Math.min(boxen.length - 1, i + 1);
  const t = Math.max(0, Math.min(1, f - i));
  return midden(boxen[i]) * (1 - t) + midden(boxen[j]) * t;
}

// Sorteren voor de collectie.
export const SORTERINGEN = {
  nieuw: 'Laatst toegevoegd',
  artiest: 'Artiest',
  titel: 'Titel',
  jaar: 'Jaar',
  sterren: 'Beoordeling',
  plek: 'Plek in de kast',
};
export function sorteer(platen, wijze = 'nieuw') {
  const tekst = (p, veld) => String(p[veld] || p.gelezen?.[veld] || '').toLowerCase().replace(/^the /, '');
  const plek = (a, b) => a.vakId.localeCompare(b.vakId) || a.positie - b.positie;
  const lijst = [...platen];
  const leegAchter = (a, b) => (a === '') - (b === '');
  switch (wijze) {
    case 'artiest':
      return lijst.sort((a, b) => leegAchter(tekst(a, 'artiest'), tekst(b, 'artiest')) || tekst(a, 'artiest').localeCompare(tekst(b, 'artiest')) || tekst(a, 'titel').localeCompare(tekst(b, 'titel')));
    case 'titel':
      return lijst.sort((a, b) => leegAchter(tekst(a, 'titel'), tekst(b, 'titel')) || tekst(a, 'titel').localeCompare(tekst(b, 'titel')));
    case 'jaar':
      return lijst.sort((a, b) => (a.jaar || 9999) - (b.jaar || 9999) || plek(a, b));
    case 'sterren':
      return lijst.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || plek(a, b));
    case 'plek':
      return lijst.sort(plek);
    default:
      return lijst.sort((a, b) => (b.toegevoegd ?? 0) - (a.toegevoegd ?? 0) || plek(a, b));
  }
}

// Een plaat pakken om te draaien: hij is uit de kast en telt als gedraaid.
export function draai(plaat, nu = Date.now()) {
  plaat.eruit = nu;
  plaat.gedraaid = (plaat.gedraaid ?? 0) + 1;
  plaat.laatstGedraaid = nu;
  return plaat;
}

// Terug op de plek waar hij stond.
export function terugOpPlek(plaat) {
  plaat.eruit = null;
  return plaat;
}

// Digitaal draaien (Spotify of elders): telt mee, maar de plaat blijft in de kast.
// Binnen een half uur nog eens (bv. een ander nummer) telt niet opnieuw.
export const DIGITAAL_PAUZE = 30 * 60 * 1000;
export function draaiDigitaal(plaat, nu = Date.now()) {
  if (plaat.laatstDigitaal && nu - plaat.laatstDigitaal < DIGITAAL_PAUZE) return false;
  plaat.gedraaid = (plaat.gedraaid ?? 0) + 1;
  plaat.gedraaidDigitaal = (plaat.gedraaidDigitaal ?? 0) + 1;
  plaat.laatstGedraaid = nu;
  plaat.laatstDigitaal = nu;
  return true;
}

// Hoe vaak gedraaid: alles, alleen de plaat zelf, of alleen digitaal.
export function aantalGedraaid(plaat, soort = 'alles') {
  const dig = plaat.gedraaidDigitaal ?? 0;
  if (soort === 'digitaal') return dig;
  if (soort === 'plaat') return Math.max(0, (plaat.gedraaid ?? 0) - dig);
  return plaat.gedraaid ?? 0;
}

// Meest gedraaid eerst; bij gelijk aantal de laatst gedraaide.
export function meestGedraaid(platen, max = 20, soort = 'alles') {
  const laatst = (p) => (soort === 'digitaal' ? p.laatstDigitaal : p.laatstGedraaid) ?? 0;
  return platen
    .filter((p) => aantalGedraaid(p, soort) > 0)
    .sort((a, b) => aantalGedraaid(b, soort) - aantalGedraaid(a, soort) || laatst(b) - laatst(a))
    .slice(0, max);
}
