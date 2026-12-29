// Van gelezen ruggen naar platen op hun plek in de kast.
import { overlap, rangschik, statusVoor } from './match.js';
import { naarPlaat } from './discogs.js';
import { platenInVak, volgendePositie } from './kast.js';
import { vergelijkVak, zoekVerhuisd, lijktOp, lezingLeesbaar, plaatLeesbaar, ZELFDE } from './verhuis.js';
import { koppelOpPlek } from './plek.js';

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
  const zelfdeAlbum = plaat.masterId && plaat.masterId === velden.masterId;
  Object.assign(plaat, velden);
  plaat.status = 'herkend';
  // De kandidaten blijven: via de hoes kun je later nog een andere versie kiezen.
  plaat.discogsInstanceId = null;
  delete plaat.discogsMapId;
  // Opnieuw zoeken op Spotify, behalve bij een andere persing van een zelf gekozen album.
  if (!(zelfdeAlbum && plaat.spotify?.handmatig)) delete plaat.spotify;
  return plaat;
}

// Bestaande beoordeling en notitie uit Discogs gebruiken, zolang de app er zelf
// nog geen heeft. Geeft true als er iets veranderde.
export function neemOver(plaat, ex) {
  let anders = false;
  if (plaat.rating == null && ex.rating) {
    plaat.rating = ex.rating;
    anders = true;
  }
  if (plaat.notitie == null && ex.notitie) {
    plaat.notitie = ex.notitie;
    anders = true;
  }
  if (ex.mapId != null && plaat.discogsMapId !== ex.mapId) {
    plaat.discogsMapId = ex.mapId;
    anders = true;
  }
  return anders;
}

// Een herkende plaat koppelen aan een exemplaar dat al in de eigen collectie staat.
// Is dat een andere persing van hetzelfde album, dan wordt het die persing.
export function koppelExemplaar(plaat, ex) {
  if (ex.releaseId !== plaat.discogsId) {
    plaat.discogsId = ex.releaseId;
    if (ex.masterId) plaat.masterId = ex.masterId;
    for (const veld of ['jaar', 'label', 'catno', 'hoes']) if (ex[veld]) plaat[veld] = ex[veld];
    plaat.discogsUrl = `https://www.discogs.com/release/${ex.releaseId}`;
  }
  plaat.discogsInstanceId = ex.instanceId;
  plaat.discogsDoorApp = false;
  delete plaat.discogsFout;
  neemOver(plaat, ex);
  return plaat;
}

// Welke exemplaren moeten uit Discogs als deze platen verdwijnen? Alleen wat de app
// zelf toevoegde, en niet zolang een andere plaat hetzelfde exemplaar nog gebruikt.
// Die andere plaat neemt dan het "door de app toegevoegd" over.
export function opruimLijst(weg, rest) {
  const verwijder = [];
  const overgedragen = [];
  const klaar = new Set();
  for (const p of weg) {
    if (!p.discogsDoorApp || !p.discogsInstanceId || klaar.has(p.discogsInstanceId)) continue;
    klaar.add(p.discogsInstanceId);
    const deler = rest.find((q) => q.discogsInstanceId === p.discogsInstanceId);
    if (deler) {
      deler.discogsDoorApp = true;
      overgedragen.push(deler);
    } else {
      verwijder.push({ releaseId: p.discogsId, instanceId: p.discogsInstanceId });
    }
  }
  return { verwijder, overgedragen };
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

// Wat er van een rug gelezen is, in de vorm die identificeer verwacht.
function lezingVan(r) {
  return {
    tekst: r.tekst,
    artiest: r.artiest,
    titel: r.titel,
    catalogusnummer: r.catalogusnummer,
    label: r.label,
    jaar: r.jaar,
    genre: r.genre,
    leesbaarheid: r.leesbaarheid,
  };
}

function nieuwePlaat(r, { vakId, positie, foto, nieuwId }) {
  return {
    id: nieuwId(),
    vakId,
    positie,
    fotoId: foto.id,
    rugBox: rugBox(r),
    rugTekst: r.tekst,
    artiest: '',
    titel: '',
    status: 'bezig',
    toegevoegd: Date.now(),
  };
}

// Een bekende plaat staat (weer) op deze plek van deze foto.
function zetOpFoto(p, r, { vakId, positie, foto }) {
  Object.assign(p, { vakId, positie, fotoId: foto.id, rugBox: rugBox(r), nietGezien: false, eruit: null });
  delete p.plekOnzeker;
  delete p.plekVast;
  delete p.rugBeeld;
  if (r.tekst) p.rugTekst = r.tekst;
}

// Eén voor één opzoeken; na elke plaat een seintje voor het scherm.
// formaat: 'lp' of 'cd', de soort van het vak; zo zoekt Discogs het juiste formaat.
async function identificeerAlle(paren, discogs, bijVoortgang, lijst, formaat = 'lp') {
  for (const [plaat, r] of paren) {
    try {
      await identificeer(plaat, { ...lezingVan(r), formaat }, discogs);
    } catch (fout) {
      Object.assign(plaat, { artiest: r.artiest, titel: r.titel, status: 'twijfel', fout: String(fout.message ?? fout) });
    }
    bijVoortgang(lijst, plaat);
  }
}

// Horen er platen uit een ander vak bij deze foto, dan beslist de gebruiker of ze
// verhuizen (true) of blijven staan, waarna de rug een nieuwe plaat wordt (false).
// Platen die in dit vak zelf alleen "niet gezien" waren, verhuizen zonder vraag.
async function magVerhuizen(vakId, platen, bijVerhuizen) {
  const andere = [...platen].filter((p) => p.vakId !== vakId);
  if (!andere.length) return true;
  return bijVerhuizen({ aantal: andere.length, vanVakken: [...new Set(andere.map((p) => p.vakId))] });
}

// Verwerkt de ruggen van één extra foto van een vak: overlap met het vak overslaan,
// platen uit een ander vak verhuizen, de rest achteraan in het vak zetten en
// identificeren. Geeft de nieuwe en de verhuisde platen terug.
export async function verwerkRuggen({ foto, ruggen, vakId, platen, discogs, nieuwId, formaat = 'lp', bijVoortgang = () => {}, bijVerhuizen = async () => true }) {
  const bestaande = platenInVak(platen, vakId);
  const gelezen = ruggen.map((r) => ({ rugTekst: r.tekst, artiest: r.artiest, titel: r.titel }));
  const lezingen = ruggen.map(lezingVan);
  const overslaan = overlap(bestaande, gelezen);
  // Wat de eindoverlap mist (handmatige platen, onleesbare ruggen) vangt de plek op de foto.
  const opPlek = new Map([...koppelOpPlek(bestaande, ruggen, lezingen)].filter(([i]) => i >= overslaan));
  const elders = platen.filter((p) => p.vakId !== vakId || p.nietGezien);
  const rest = ruggen.map((r, i) => i).filter((i) => i >= overslaan && !opPlek.has(i));
  const uitElders = zoekVerhuisd(rest.map((i) => lezingen[i]), elders);
  if (!(await magVerhuizen(vakId, uitElders.values(), bijVerhuizen))) {
    for (const [k, p] of [...uitElders]) if (p.vakId !== vakId) uitElders.delete(k);
  }
  let positie = volgendePositie(platen, vakId);
  const nieuwe = [];
  const verhuisd = [];
  const bijgewerkt = [];
  const teDoen = [];
  foto.ruggen = ruggen.map((r, i) => ({ ...r, plaatId: i < overslaan ? bestaande[bestaande.length - overslaan + i].id : null }));
  for (const [i, p] of opPlek) {
    foto.ruggen[i].plaatId = p.id;
    // Een plaat zonder naam die nu wel leesbaar is: alsnog opzoeken.
    if (!plaatLeesbaar(p) && lezingLeesbaar(lezingen[i])) {
      p.status = 'bezig';
      bijgewerkt.push(p);
      teDoen.push([p, ruggen[i]]);
    }
  }
  rest.forEach((i, k) => {
    const r = ruggen[i];
    const oud = uitElders.get(k);
    if (oud) {
      oud.verhuisdVan = oud.vakId;
      zetOpFoto(oud, r, { vakId, positie: positie++, foto });
      foto.ruggen[i].plaatId = oud.id;
      verhuisd.push(oud);
      return;
    }
    const plaat = nieuwePlaat(r, { vakId, positie: positie++, foto, nieuwId });
    foto.ruggen[i].plaatId = plaat.id;
    nieuwe.push(plaat);
    teDoen.push([plaat, r]);
  });
  const alle = [...nieuwe, ...bijgewerkt];
  bijVoortgang(alle);
  await identificeerAlle(teDoen, discogs, bijVoortgang, alle, formaat);
  return { nieuwe, overgeslagen: overslaan, verhuisd, bijgewerkt, opPlek: opPlek.size };
}

// Een vak opnieuw gescand: de foto is nu de waarheid. Bekende platen houden hun
// gegevens en krijgen hun nieuwe plek, platen uit andere vakken verhuizen hierheen,
// wat er niet meer staat is "niet gezien", de rest is nieuw.
export async function verwerkOpnieuw({ foto, ruggen, vakId, platen, discogs, nieuwId, formaat = 'lp', bijVoortgang = () => {}, bijVerhuizen = async () => true }) {
  const oud = platenInVak(platen, vakId);
  const inVak = new Set(oud);
  const elders = platen.filter((p) => !inVak.has(p));
  const lezingen = ruggen.map(lezingVan);
  const { uitkomst, nietGezien } = vergelijkVak(oud, lezingen, elders);
  const verhuizen = uitkomst.filter((u) => u.soort === 'verhuisd' && u.plaat.vakId !== vakId);
  if (verhuizen.length && !(await magVerhuizen(vakId, verhuizen.map((u) => u.plaat), bijVerhuizen))) {
    for (const u of verhuizen) {
      u.soort = 'nieuw';
      u.plaat = null;
    }
  }
  const nieuwe = [];
  const bijgewerkt = [];
  const verhuisd = [];
  const teDoen = [];
  foto.ruggen = ruggen.map((r) => ({ ...r, plaatId: null }));
  uitkomst.forEach((u, i) => {
    const r = ruggen[i];
    if (u.plaat) {
      const p = u.plaat;
      if (u.soort === 'verhuisd') {
        p.verhuisdVan = p.vakId;
        verhuisd.push(p);
      } else {
        bijgewerkt.push(p);
      }
      // Nog niet herkend en nu beter te lezen: opnieuw opzoeken.
      const opnieuw = p.status !== 'herkend' && lezingLeesbaar(lezingen[i]) && lijktOp(p, lezingen[i]) < ZELFDE;
      zetOpFoto(p, r, { vakId, positie: i, foto });
      foto.ruggen[i].plaatId = p.id;
      if (opnieuw) {
        p.status = 'bezig';
        teDoen.push([p, r]);
      }
      return;
    }
    const plaat = nieuwePlaat(r, { vakId, positie: i, foto, nieuwId });
    foto.ruggen[i].plaatId = plaat.id;
    nieuwe.push(plaat);
    teDoen.push([plaat, r]);
  });
  for (const p of nietGezien) p.nietGezien = true;
  const alle = [...nieuwe, ...bijgewerkt, ...verhuisd];
  bijVoortgang(alle);
  await identificeerAlle(teDoen, discogs, bijVoortgang, alle, formaat);
  return { nieuwe, bijgewerkt, verhuisd, nietGezien };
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
