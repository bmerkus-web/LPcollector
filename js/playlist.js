// De playlist van de week: van elke plaat uit de stapels één nummer op Spotify.
// Verversen geeft van elke plaat een ander nummer, tot ze allemaal geweest zijn.
import { normArtiest, normTitel } from './spotify.js';
import { THEMAS } from './ontdek.js';

export const PLAYLIST_NAAM = 'Uit de Groef';

// De platen van de week in de volgorde van de stapels, elke plaat één keer.
export function platenVanDeWeek(stapels) {
  const gezien = new Set();
  const uit = [];
  for (const t of THEMAS) {
    for (const k of stapels.themas[t.id] ?? []) {
      if (gezien.has(k.id)) continue;
      gezien.add(k.id);
      uit.push({ id: k.id, thema: t.id });
    }
  }
  return uit;
}

// Tussenstukjes en heel korte nummers liever niet.
const KORT = 75 * 1000;
const RUIS = /\b(intro|outro|interlude|reprise|skit|untitled)\b/i;

// Het nummer voor deze plaat. nummers: de tracklist op Spotify, elk met id, naam en ms.
// eigen: wat je zelf draaide ([id, naam, minuten]); voorkeur: namen op volgorde
// van het model; gehad: ids die al eens in de playlist stonden.
// Geeft { id, naam, waarom } en of de ronde opnieuw begon, of null.
export function kiesNummer(nummers, { eigen = [], voorkeur = [], gehad = [] } = {}) {
  if (!nummers?.length) return null;
  const opNaam = new Map(nummers.map((n) => [normTitel(n.naam), n]));
  const opId = new Map(nummers.map((n) => [n.id, n]));
  const volgorde = [];
  const voeg = (n, waarom) => {
    if (n && !volgorde.some((v) => v.n.id === n.id)) volgorde.push({ n, waarom });
  };
  for (const [id, naam] of eigen) voeg(opId.get(id) ?? opNaam.get(normTitel(naam)), 'eigen');
  for (const naam of voorkeur) voeg(opNaam.get(normTitel(naam)), 'model');
  const rest = nummers.filter((n) => !(n.ms < KORT) && !RUIS.test(n.naam));
  for (const n of rest) voeg(n, 'album');
  for (const n of nummers) voeg(n, 'album');
  const al = new Set(gehad);
  const vrij = volgorde.find((v) => !al.has(v.n.id));
  if (vrij) return { id: vrij.n.id, naam: vrij.n.naam, waarom: vrij.waarom, opnieuw: false };
  return { id: volgorde[0].n.id, naam: volgorde[0].n.naam, waarom: volgorde[0].waarom, opnieuw: true };
}

// Wat je zelf van dit album draaide, uit het smaakprofiel.
export const eigenNummers = (smaak, p) => smaak?.nummers?.[`${normArtiest(p.artiest)}|${normTitel(p.titel)}`] ?? [];

// Wat er aan het model gaat: per plaat de tracklist.
export function nummerVraag(lijst) {
  return lijst.map(({ id, p, nummers }) => ({ id, album: `${p.artiest} - ${p.titel}${p.jaar ? ` (${p.jaar})` : ''}`, nummers: nummers.map((n) => n.naam) }));
}

// Het antwoord van het model: per plaat de namen op volgorde, alleen bestaande nummers.
export function voorkeurUitAntwoord(json, lijst) {
  const bekend = new Map(lijst.map(({ id, nummers }) => [id, new Set(nummers.map((n) => normTitel(n.naam)))]));
  const uit = {};
  for (const a of json?.albums ?? []) {
    const namen = bekend.get(a.id);
    if (!namen) continue;
    uit[a.id] = (a.nummers ?? []).filter((n) => namen.has(normTitel(n))).slice(0, 5);
  }
  return uit;
}

export function beschrijving(week, aantal) {
  return `Uit je eigen platenkast, week ${Number(String(week).split('W')[1])}: ${aantal} platen, van elke plaat één nummer. Gemaakt met Groef.`;
}
