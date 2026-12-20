// Van gelezen ruggen naar platen op hun plek in de kast.
import { overlap, rangschik, statusVoor } from './match.js';
import { naarPlaat } from './discogs.js';
import { platenInVak, volgendePositie } from './kast.js';

const MAX_KANDIDATEN = 6;

function kandidatenVan(gerangschikt) {
  return gerangschikt.slice(0, MAX_KANDIDATEN).map(({ kandidaat, score }) => ({
    ...naarPlaat(kandidaat),
    score: Math.round(score * 100) / 100,
  }));
}

// Wat Claude zelf over de plaat zei, voor als Discogs er niet is of niets vindt.
function eigenLezing(gelezen) {
  return {
    artiest: gelezen.artiest ?? '',
    titel: gelezen.titel ?? '',
    label: gelezen.label ?? '',
    catno: gelezen.catalogusnummer ?? '',
    jaar: Number(gelezen.jaar) || null,
    genres: gelezen.genre ? [gelezen.genre] : [],
  };
}

// Zoekt een gelezen rug of hoes op in Discogs en vult de plaat aan.
// Zonder Discogs gaan we af op hoe goed de tekst leesbaar was.
export async function identificeer(plaat, gelezen, discogs) {
  plaat.gelezen = gelezen;
  if (gelezen.leesbaarheid === 'onleesbaar' || (!gelezen.artiest && !gelezen.titel && !gelezen.catalogusnummer)) {
    plaat.status = 'onbekend';
    return plaat;
  }
  if (!discogs) {
    Object.assign(plaat, eigenLezing(gelezen));
    plaat.status = gelezen.leesbaarheid === 'goed' ? 'herkend' : 'twijfel';
    return plaat;
  }
  const gerangschikt = rangschik(gelezen, await discogs.zoek(gelezen));
  plaat.kandidaten = kandidatenVan(gerangschikt);
  const beste = gerangschikt[0];
  if (!beste) {
    Object.assign(plaat, eigenLezing(gelezen));
    plaat.status = gelezen.leesbaarheid === 'goed' ? 'twijfel' : 'onbekend';
    return plaat;
  }
  Object.assign(plaat, naarPlaat(beste.kandidaat));
  plaat.score = Math.round(beste.score * 100) / 100;
  plaat.status = statusVoor(beste.score);
  return plaat;
}

// Kiest een kandidaat (na twijfel of na een hoesfoto) als de juiste plaat.
export function kies(plaat, kandidaat) {
  const { score, ...velden } = kandidaat;
  Object.assign(plaat, velden);
  plaat.status = 'herkend';
  plaat.kandidaten = [];
  plaat.discogsInstanceId = null;
  return plaat;
}

// De plek van een rug op de foto; met helling als de foto zelf de randen gaf.
export function rugBox(r) {
  const box = { x_links: r.x_links, x_rechts: r.x_rechts };
  if (r.helling_links !== undefined) {
    box.helling_links = r.helling_links;
    box.helling_rechts = r.helling_rechts;
  }
  return box;
}

// Verwerkt de ruggen van één foto: overlap met het vak overslaan, de rest
// achteraan in het vak zetten en identificeren. Geeft de nieuwe platen terug.
export async function verwerkRuggen({ foto, ruggen, vakId, platen, discogs, nieuwId, bijVoortgang = () => {} }) {
  const bestaande = platenInVak(platen, vakId);
  const gelezen = ruggen.map((r) => ({ rugTekst: r.tekst, artiest: r.artiest, titel: r.titel }));
  const overslaan = overlap(bestaande, gelezen);
  let positie = volgendePositie(platen, vakId);
  const nieuwe = [];
  foto.ruggen = ruggen.map((r, i) => ({ ...r, plaatId: i < overslaan ? bestaande[bestaande.length - overslaan + i].id : null }));
  for (let i = overslaan; i < ruggen.length; i++) {
    const r = ruggen[i];
    const plaat = {
      id: nieuwId(),
      vakId,
      positie: positie++,
      fotoId: foto.id,
      rugBox: rugBox(r),
      rugTekst: r.tekst,
      artiest: '',
      titel: '',
      status: 'bezig',
      toegevoegd: Date.now(),
    };
    foto.ruggen[i].plaatId = plaat.id;
    nieuwe.push(plaat);
  }
  bijVoortgang(nieuwe);
  for (let i = 0; i < nieuwe.length; i++) {
    const r = ruggen[overslaan + i];
    try {
      await identificeer(nieuwe[i], {
        tekst: r.tekst,
        artiest: r.artiest,
        titel: r.titel,
        catalogusnummer: r.catalogusnummer,
        label: r.label,
        jaar: r.jaar,
        genre: r.genre,
        leesbaarheid: r.leesbaarheid,
      }, discogs);
    } catch (fout) {
      Object.assign(nieuwe[i], { artiest: r.artiest, titel: r.titel, status: 'twijfel', fout: String(fout.message ?? fout) });
    }
    bijVoortgang(nieuwe, nieuwe[i]);
  }
  return { nieuwe, overgeslagen: overslaan };
}

// Hoe de foto met ruggen getoond wordt: zo ver ingezoomd dat elke rug aan te tikken is,
// en een teken om dichterbij te fotograferen als veel smalle ruggen onleesbaar zijn.
export const MIN_RUG_PX = 16;
export function weergave(ruggen, fotoBreedte, kaartBreedte) {
  if (!ruggen.length || !fotoBreedte || !kaartBreedte) return { zoom: 1, teVer: false };
  const gemiddeld = ruggen.reduce((som, r) => som + (r.x_rechts - r.x_links), 0) / ruggen.length;
  const opScherm = (gemiddeld / fotoBreedte) * kaartBreedte;
  const zoom = Math.min(4, Math.max(1, MIN_RUG_PX / Math.max(opScherm, 0.1)));
  const onleesbaar = ruggen.filter((r) => r.leesbaarheid === 'onleesbaar').length / ruggen.length;
  return { zoom: Math.round(zoom * 100) / 100, teVer: ruggen.length > 40 && onleesbaar > 0.4 };
}

// Platen die herkend zijn maar nog niet in de Discogs-collectie staan.
export function teSynchroniseren(platen) {
  return platen.filter((p) => p.status === 'herkend' && p.discogsId && !p.discogsInstanceId);
}

const RANG = { herkend: 0, twijfel: 1, onbekend: 2, bezig: 3 };

// Twee platen die één plaat blijken (bijvoorbeeld boven- en onderkant van een
// scheve rug): de best herkende blijft, met de rug over beide en de plek van de linker.
export function plakPlaten(a, b) {
  const [links, rechts] = a.positie <= b.positie ? [a, b] : [b, a];
  const score = (p) => (RANG[p.status] ?? 3) * 2 + (p.titel || p.artiest ? 0 : 1);
  const blijft = score(rechts) < score(links) ? rechts : links;
  const weg = blijft === links ? rechts : links;
  if (links.rugBox && rechts.rugBox && links.fotoId === rechts.fotoId) {
    const box = { x_links: links.rugBox.x_links, x_rechts: rechts.rugBox.x_rechts };
    if (links.rugBox.helling_links !== undefined) box.helling_links = links.rugBox.helling_links;
    if (rechts.rugBox.helling_rechts !== undefined) box.helling_rechts = rechts.rugBox.helling_rechts;
    blijft.rugBox = box;
    blijft.fotoId = links.fotoId;
  }
  const teksten = [links.rugTekst, rechts.rugTekst].filter(Boolean);
  blijft.rugTekst = [...new Set(teksten)].join(' ');
  blijft.positie = links.positie;
  if (weg.favoriet) blijft.favoriet = true;
  if (!blijft.hoes && !blijft.hoesFotoId && weg.hoesFotoId) blijft.hoesFotoId = weg.hoesFotoId;
  return { blijft, weg };
}

// Welke plaat vooraan komt als deze weggaat: de volgende, of anders de vorige.
export function buurNa(lijst, id) {
  const i = lijst.findIndex((p) => p.id === id);
  if (i < 0) return null;
  return lijst[i + 1] ?? lijst[i - 1] ?? null;
}
