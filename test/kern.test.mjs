import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { verwerkteMaat, rondEven } from '../js/beeld.js';
import { normaliseer, gelijkenis, splitsDiscogsTitel, scoreKandidaat, statusVoor, rangschik, overlap } from '../js/match.js';
import { vakNaam, alleVakken, platenInVak, volgendePositie, plekInVak, verschuif, kastVan, ruimOp, naamVan, voorstelNaam, nieuwVak, hernoemVak, zonderVak, verhuisVak, voegLegeIn } from '../js/kast.js';
import { zoek, facetten, decennium } from '../js/zoeken.js';
import { zoekParams, naarPlaat, Discogs, exemplaarVan, vindInCollectie, gewoneTekst } from '../js/discogs.js';
import { leesAntwoord, schoonRuggen, leesRuggen, leesHoes, zetSdkLader, zetFetch, zetKostenTeller, RUGGEN_SCHEMA, HOES_SCHEMA, verzoekVoor, NIVEAUS, OPENAI_MODELLEN, VAK_TOKENS, kostenPerVak, openaiVerzoek, leesOpenAI, kostenVan, aanbiederVan } from '../js/herkenning.js';
import { verwerkRuggen, identificeer, kies, teSynchroniseren, neemOver, koppelExemplaar, opruimLijst } from '../js/scan.js';
import { draaiDigitaal, aantalGedraaid, meestGedraaid as meestGedraaidSoort, DIGITAAL_PAUZE } from '../js/kaft.js';
import { stelVoor, neemPlekken, legLangs, eigenRug, verzet, opMaat, ankersVan } from '../js/vernieuw.js';
import { verdeelOpMaat } from '../js/opmaat.js';
import { vingerafdruk, lijktBeeld } from '../js/rugbeeld.js';
import * as sp from '../js/spotify.js';

// ---------- Beeld ----------
test('Afronden zoals de API: helften naar het even getal', () => {
  assert.equal(rondEven(2.5), 2);
  assert.equal(rondEven(3.5), 4);
  assert.equal(rondEven(3.4), 3);
});

test('Verwerkte maat volgt de voorbeelden uit de documentatie (standaardniveau)', () => {
  assert.deepEqual(verwerkteMaat(1920, 1080, 1568, 1568), [1456, 819]);
  assert.deepEqual(verwerkteMaat(1075, 1520, 1568, 1568), [924, 1307]);
});

test('Verwerkte maat: een kleine foto blijft gelijk, een grote past binnen de grenzen', () => {
  assert.deepEqual(verwerkteMaat(1000, 800), [1000, 800]);
  const [w, h] = verwerkteMaat(4032, 3024);
  assert.ok(Math.ceil(w / 28) * Math.ceil(h / 28) <= 4784);
  assert.ok(w <= 2576 && h <= 2576);
  assert.ok(Math.abs(w / h - 4032 / 3024) < 0.01);
});

// ---------- Matching ----------
test('Normaliseren: accenten, lidwoord, nummer achter artiest en leestekens weg', () => {
  assert.equal(normaliseer('The Beatles'), 'beatles');
  assert.equal(normaliseer('Björk (2)'), 'bjork');
  assert.equal(normaliseer('Simon & Garfunkel'), 'simon and garfunkel');
});

test('Gelijkenis: gelijk is 1, iets anders is laag, een leesfout scoort nog hoog', () => {
  assert.equal(gelijkenis('Abbey Road', 'abbey road'), 1);
  assert.ok(gelijkenis('Abbey Road', 'Thriller') < 0.2);
  assert.ok(gelijkenis('Rumours', 'Rumoura') > 0.6);
});

test('Discogs-titel splitsen in artiest en titel', () => {
  assert.deepEqual(splitsDiscogsTitel('Fleetwood Mac - Rumours'), { artiest: 'Fleetwood Mac', titel: 'Rumours' });
  assert.deepEqual(splitsDiscogsTitel('Nirvana (2) - Local Anaesthetic'), { artiest: 'Nirvana', titel: 'Local Anaesthetic' });
});

test('Score: goede lezing is herkend, half gelezen is twijfel, catalogusnummer helpt', () => {
  const k = { title: 'Fleetwood Mac - Rumours', catno: 'WB 56 344' };
  assert.equal(statusVoor(scoreKandidaat({ artiest: 'Fleetwood Mac', titel: 'Rumours' }, k)), 'herkend');
  assert.equal(statusVoor(scoreKandidaat({ artiest: '', titel: 'Rumours' }, k)), 'twijfel');
  assert.equal(statusVoor(scoreKandidaat({ artiest: 'Fleetwod Mac', titel: '', catalogusnummer: 'WB56344' }, k)), 'herkend');
  assert.equal(statusVoor(scoreKandidaat({ artiest: 'ABBA', titel: 'Arrival' }, k)), 'onbekend');
});

test('Rangschikken zet de best passende kandidaat vooraan', () => {
  const r = rangschik({ artiest: 'Pink Floyd', titel: 'Animals' }, [
    { title: 'Pink Floyd - Meddle' },
    { title: 'Pink Floyd - Animals' },
  ]);
  assert.equal(r[0].kandidaat.title, 'Pink Floyd - Animals');
});

test('Overlap: ruggen die al achteraan in het vak staan worden overgeslagen', () => {
  const vak = [
    { rugTekst: 'DAVID BOWIE LOW' },
    { rugTekst: 'KRAFTWERK AUTOBAHN' },
    { rugTekst: 'TALKING HEADS REMAIN IN LIGHT' },
  ];
  const nieuw = [
    { rugTekst: 'KRAFTWERK AUTOBAHN' },
    { rugTekst: 'TALKING HEADS REMAIN IN LIGHT' },
    { rugTekst: 'BRIAN ENO ANOTHER GREEN WORLD' },
  ];
  assert.equal(overlap(vak, nieuw), 2);
  assert.equal(overlap(vak, [{ rugTekst: 'BRIAN ENO ANOTHER GREEN WORLD' }]), 0);
  assert.equal(overlap([], nieuw), 0);
});

test('Overlap: een onleesbare rug tussen herkende ruggen telt mee als dezelfde plek', () => {
  const vak = [
    { rugTekst: 'KRAFTWERK AUTOBAHN', artiest: '', titel: '' },
    { rugTekst: '', artiest: '', titel: '' },
    { rugTekst: 'FLEETWOOD MAC RUMOURS', artiest: '', titel: '' },
  ];
  const nieuw = [
    { rugTekst: 'KRAFTWERK AUTOBAHN', artiest: 'Kraftwerk', titel: 'Autobahn' },
    { rugTekst: '', artiest: '', titel: '' },
    { rugTekst: 'FLEETWOOD MAC RUMOURS', artiest: 'Fleetwood Mac', titel: 'Rumours' },
  ];
  assert.equal(overlap(vak, nieuw), 3);
  // Alleen onleesbare ruggen zijn geen bewijs van overlap.
  assert.equal(overlap([{ rugTekst: '' }], [{ rugTekst: '' }, { rugTekst: 'X Y' }]), 0);
});

// ---------- Kast ----------
test('Vaknamen: kolom is een letter, rij een nummer', () => {
  assert.equal(vakNaam('0-0'), 'A1');
  assert.equal(vakNaam('2-1'), 'B3');
  assert.equal(alleVakken({ rijen: 2, kolommen: 3 }).length, 6);
});

test('Plek in vak: volgorde, volgende positie en verschuiven', () => {
  const platen = [
    { id: 'a', vakId: '0-0', positie: 2 },
    { id: 'b', vakId: '0-0', positie: 0 },
    { id: 'c', vakId: '0-0', positie: 1 },
    { id: 'd', vakId: '0-1', positie: 0 },
  ];
  assert.deepEqual(platenInVak(platen, '0-0').map((p) => p.id), ['b', 'c', 'a']);
  assert.equal(volgendePositie(platen, '0-0'), 3);
  assert.equal(volgendePositie(platen, '1-1'), 0);
  assert.deepEqual(plekInVak(platen[2], platen), { index: 1, totaal: 3, fractie: 0.5 });
  verschuif(platen, platen[2], -1);
  assert.deepEqual(platenInVak(platen, '0-0').map((p) => p.id), ['c', 'b', 'a']);
  assert.deepEqual(verschuif(platen, platen[2], -1), []);
});

// ---------- Zoeken ----------
const collectie = [
  { id: '1', artiest: 'Miles Davis', titel: 'Kind of Blue', jaar: 1959, genres: ['Jazz'], label: 'Columbia' },
  { id: '2', artiest: 'Herman Brood', titel: 'Shpritsz', jaar: 1978, genres: ['Rock'] },
  { id: '3', artiest: 'John Coltrane', titel: 'Blue Train', jaar: 1957, genres: ['Jazz'], stijlen: ['Hard Bop'] },
];

test('Zoeken op tekst (alle woorden), genre en decennium', () => {
  assert.deepEqual(zoek(collectie, { tekst: 'blue' }).map((p) => p.id), ['1', '3']);
  assert.deepEqual(zoek(collectie, { tekst: 'blue miles' }).map((p) => p.id), ['1']);
  assert.deepEqual(zoek(collectie, { genre: 'Rock' }).map((p) => p.id), ['2']);
  assert.deepEqual(zoek(collectie, { genre: 'Hard Bop' }).map((p) => p.id), ['3']);
  assert.deepEqual(zoek(collectie, { decennium: 1950 }).map((p) => p.id), ['1', '3']);
  assert.deepEqual(zoek(collectie, { tekst: 'columbia' }).map((p) => p.id), ['1']);
  assert.equal(zoek(collectie).length, 3);
  assert.equal(decennium(1978), 1970);
});

test('Facetten: genres op aantal, decennia op volgorde', () => {
  assert.deepEqual(facetten(collectie), { genres: ['Jazz', 'Rock'], decennia: [1950, 1970] });
});

// ---------- Discogs ----------
test('Zoekopdrachten: eerst catalogusnummer, dan artiest en titel, dan vrij', () => {
  const p = zoekParams({ artiest: 'Kraftwerk', titel: 'Autobahn', catalogusnummer: '6305 231' });
  assert.equal(p.length, 3);
  assert.equal(p[0].catno, '6305 231');
  assert.equal(p[1].release_title, 'Autobahn');
  assert.equal(p[2].q, 'Kraftwerk Autobahn');
  assert.deepEqual(zoekParams({ tekst: 'VERSLETEN' }).map((x) => x.q), ['VERSLETEN']);
});

test('Zoekresultaat omzetten naar een plaat', () => {
  const p = naarPlaat({ id: 7, title: 'Kraftwerk - Autobahn', year: '1974', label: ['Philips'], genre: ['Electronic'], uri: '/release/7', thumb: 't.jpg' });
  assert.equal(p.artiest, 'Kraftwerk');
  assert.equal(p.jaar, 1974);
  assert.equal(p.label, 'Philips');
  assert.equal(p.discogsUrl, 'https://www.discogs.com/release/7');
});

function nepFetch(routes) {
  const log = [];
  const haal = async (url, opties = {}) => {
    log.push({ url, methode: opties.method ?? 'GET', auth: opties.headers?.Authorization });
    for (const [patroon, antwoord] of routes) {
      if (url.includes(patroon)) return { ok: true, status: 200, json: async () => antwoord };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { haal, log };
}

test('Discogs: zoeken stuurt de token mee en stopt bij de eerste treffers', async () => {
  const { haal, log } = nepFetch([['release_title=Autobahn', { results: [{ id: 1, title: 'Kraftwerk - Autobahn' }] }]]);
  const d = new Discogs('geheim', haal);
  const r = await d.zoek({ artiest: 'Kraftwerk', titel: 'Autobahn' });
  assert.equal(r.length, 1);
  assert.equal(log.length, 1);
  assert.equal(log[0].auth, 'Discogs token=geheim');
});

test('Discogs: een zoekopdracht van de gebruiker gaat voor het synchroniseren op de achtergrond', async () => {
  const { haal, log } = nepFetch([['/users/tester/collection/releases/', { releases: [{ instance_id: 5, folder_id: 1 }] }], ['database/search', { results: [{ id: 1 }] }]]);
  const traag = async (...a) => {
    await new Promise((klaar) => setTimeout(klaar, 5));
    return haal(...a);
  };
  const d = new Discogs('geheim', traag);
  d.tussenpoos = 0;
  d.gebruiker = 'tester';
  const achtergrond = [d.inCollectie(1), d.inCollectie(2), d.inCollectie(3), d.inCollectie(4)];
  await new Promise((klaar) => setTimeout(klaar, 0));
  const zoek = d.zoek({ artiest: 'Kraftwerk', titel: 'Autobahn' });
  await Promise.all([zoek, ...achtergrond]);
  const volgorde = log.map((l) => (l.url.includes('database/search') ? 'zoek' : 'sync'));
  // Wat al onderweg was mag af; daarna is de zoekopdracht aan de beurt, vóór de rest.
  assert.equal(volgorde.indexOf('zoek'), 1);
  assert.equal(volgorde.length, 5);
});

test('Discogs: toevoegen slaat over wat al in de collectie staat', async () => {
  const { haal, log } = nepFetch([
    ['/oauth/identity', { username: 'tester' }],
    ['/collection/releases/5', { releases: [{ instance_id: 99 }] }],
    ['/collection/releases/6', { releases: [] }],
    ['/folders/1/releases/6', { instance_id: 100 }],
  ]);
  const d = new Discogs('t', haal);
  d.laatste = -Infinity;
  assert.deepEqual(await d.voegToe(5), { instanceId: 99, mapId: undefined, nieuw: false });
  assert.deepEqual(await d.voegToe(6), { instanceId: 100, mapId: 1, nieuw: true });
  assert.equal(log.filter((l) => l.methode === 'POST').length, 1);
});

// Een exemplaar zoals Discogs het in de collectie geeft.
const ruw = (instanceId, id, masterId, rating = 0, notitie = '') => ({
  instance_id: instanceId, id, folder_id: 1, rating,
  notes: notitie ? [{ field_id: 3, value: notitie }] : [],
  basic_information: { id, master_id: masterId, title: 'Autobahn', year: 1974, artists: [{ name: 'Kraftwerk (2)' }], labels: [{ name: 'Philips', catno: '6305 231' }], cover_image: 'h.jpg' },
});

test('Discogs: exemplaar uit de collectie met beoordeling en notitie', () => {
  const e = exemplaarVan(ruw(11, 7, 70, 4, 'Mooie persing'), 3);
  assert.deepEqual(e, { instanceId: 11, releaseId: 7, masterId: 70, mapId: 1, rating: 4, notitie: 'Mooie persing', artiest: 'Kraftwerk', titel: 'Autobahn', jaar: 1974, label: 'Philips', catno: '6305 231', hoes: 'h.jpg' });
  assert.equal(exemplaarVan(ruw(11, 7, 70, 0, 'x'), 9).notitie, '');
});

test('Discogs: plaat vinden in de eigen collectie, eerst de persing, dan het album', () => {
  const col = [exemplaarVan(ruw(1, 7, 70)), exemplaarVan(ruw(2, 8, 70)), exemplaarVan(ruw(3, 9, 90))];
  assert.equal(vindInCollectie(col, { discogsId: 8, masterId: 70 }).instanceId, 2);
  assert.equal(vindInCollectie(col, { discogsId: 5, masterId: 70 }).instanceId, 1);
  assert.equal(vindInCollectie(col, { discogsId: 5, masterId: 70 }, new Set([1])).instanceId, 2);
  assert.equal(vindInCollectie(col, { discogsId: 5, masterId: null }), null);
});

test('Bestaande Discogs-beoordeling en notitie overnemen, maar niet over een eigen keuze heen', () => {
  const ex = exemplaarVan(ruw(1, 7, 70, 4, 'Kras op kant B'), 3);
  const p = { id: 'a' };
  assert.equal(neemOver(p, ex), true);
  assert.equal(p.rating, 4);
  assert.equal(p.notitie, 'Kras op kant B');
  const q = { id: 'b', rating: 0, notitie: '' };
  neemOver(q, ex);
  assert.equal(q.rating, 0);
  assert.equal(q.notitie, '');
});

test('Herkende plaat die als andere persing al in de collectie staat: die persing wordt het', () => {
  const ex = exemplaarVan(ruw(21, 8, 70, 5), 3);
  const p = koppelExemplaar({ id: 'a', status: 'herkend', discogsId: 7, masterId: 70, artiest: 'Kraftwerk', titel: 'Autobahn', jaar: 1975 }, ex);
  assert.equal(p.discogsId, 8);
  assert.equal(p.discogsInstanceId, 21);
  assert.equal(p.discogsMapId, 1);
  assert.equal(p.discogsDoorApp, false);
  assert.equal(p.rating, 5);
  assert.equal(p.jaar, 1974);
  assert.deepEqual(teSynchroniseren([p]), []);
});

test('Verwijderen: een exemplaar dat een andere plaat nog gebruikt blijft in Discogs', () => {
  const proef = { id: 'a', discogsId: 7, discogsInstanceId: 40, discogsDoorApp: true };
  const echt = { id: 'b', discogsId: 7, discogsInstanceId: 40, discogsDoorApp: false };
  const { verwijder, overgedragen } = opruimLijst([proef], [echt]);
  assert.deepEqual(verwijder, []);
  assert.deepEqual(overgedragen.map((p) => p.id), ['b']);
  assert.equal(echt.discogsDoorApp, true);
  // De laatste plaat die het exemplaar gebruikt, haalt het wel weg.
  assert.deepEqual(opruimLijst([echt], []).verwijder, [{ releaseId: 7, instanceId: 40 }]);
});

test('Verwijderen: een exemplaar dat al in Discogs stond en een los exemplaar', () => {
  const eigen = { id: 'a', discogsId: 7, discogsInstanceId: 41, discogsDoorApp: false };
  const toegevoegd = { id: 'b', discogsId: 8, discogsInstanceId: 42, discogsDoorApp: true };
  const zonder = { id: 'c', discogsId: 9, discogsDoorApp: true };
  assert.deepEqual(opruimLijst([eigen, zonder], []).verwijder, []);
  assert.deepEqual(opruimLijst([toegevoegd], [eigen]).verwijder, [{ releaseId: 8, instanceId: 42 }]);
});

test('Verwijderen: twee platen met hetzelfde exemplaar tegelijk geeft één verwijdering', () => {
  const a = { id: 'a', discogsId: 7, discogsInstanceId: 40, discogsDoorApp: true };
  const b = { id: 'b', discogsId: 7, discogsInstanceId: 40, discogsDoorApp: false };
  assert.deepEqual(opruimLijst([a, b], []).verwijder, [{ releaseId: 7, instanceId: 40 }]);
});

test('Discogs: hele collectie over meerdere pagina\'s, met notitieveld', async () => {
  const { haal, log } = nepFetch([
    ['/oauth/identity', { username: 'tester' }],
    ['/collection/fields', { fields: [{ id: 1, name: 'Media Condition', type: 'dropdown' }, { id: 3, name: 'Notes', type: 'textarea' }] }],
    ['&page=1', { pagination: { pages: 2 }, releases: [ruw(1, 7, 70, 3, 'a')] }],
    ['&page=2', { pagination: { pages: 2 }, releases: [ruw(2, 8, 80)] }],
  ]);
  const d = new Discogs('t', haal);
  d.laatste = -Infinity;
  const col = await d.collectie();
  assert.deepEqual(col.map((e) => [e.instanceId, e.rating, e.notitie]), [[1, 3, 'a'], [2, 0, '']]);
  assert.equal(log.filter((l) => l.url.includes('/collection/folders/0/releases')).length, 2);
});

test('Discogs: beoordeling en notitie naar het juiste exemplaar', async () => {
  const log = [];
  const haal = async (url, opties = {}) => {
    log.push({ url, methode: opties.method ?? 'GET', body: opties.body });
    if (url.includes('/oauth/identity')) return { ok: true, status: 200, json: async () => ({ username: 'tester' }) };
    if (url.includes('/collection/fields')) return { ok: true, status: 200, json: async () => ({ fields: [{ id: 3, name: 'Notes', type: 'textarea' }] }) };
    return { ok: true, status: 204, json: async () => null };
  };
  const d = new Discogs('t', haal);
  d.laatste = -Infinity;
  const ex = { mapId: 1, releaseId: 7, instanceId: 11 };
  await d.zetBeoordeling(ex, 4);
  await d.zetNotitie(ex, 'Kras op kant B');
  const posts = log.filter((l) => l.methode === 'POST');
  assert.match(posts[0].url, /\/users\/tester\/collection\/folders\/1\/releases\/7\/instances\/11$/);
  assert.deepEqual(JSON.parse(posts[0].body), { rating: 4 });
  assert.match(posts[1].url, /\/instances\/11\/fields\/3\?value=Kras/);
  assert.deepEqual(JSON.parse(posts[1].body), { value: 'Kras op kant B' });
});

test('Discogs-opmaak in een profiel wordt gewone tekst', () => {
  assert.equal(gewoneTekst('Founded by [a=Ralf Hütter] and [a123] on [l=Philips]. [b]Krautrock[/b] [url=http://x]site[/url]'), 'Founded by Ralf Hütter and  on Philips. Krautrock site');
});

// ---------- Herkenning ----------
test('Antwoord lezen: JSON uit het tekstblok, weigering wordt een fout', () => {
  assert.deepEqual(leesAntwoord({ stop_reason: 'end_turn', content: [{ type: 'thinking' }, { type: 'text', text: '{"a":1}' }] }), { a: 1 });
  assert.throws(() => leesAntwoord({ stop_reason: 'refusal', content: [] }));
});

test('Ruggen opschonen: binnen de foto en van links naar rechts', () => {
  const r = schoonRuggen([{ x_links: 300, x_rechts: 250 }, { x_links: -5, x_rechts: 40 }, { x_links: 990, x_rechts: 1200 }], 1000);
  assert.deepEqual(r.map((x) => [x.x_links, x.x_rechts]), [[0, 40], [250, 300], [990, 1000]]);
});

test('Ruggen lezen stuurt beeld, schema en model naar de API', async () => {
  let verzoek;
  class NepAnthropic {
    constructor(opties) {
      assert.equal(opties.dangerouslyAllowBrowser, true);
      this.beta = { messages: { create: async (v) => { verzoek = v; return { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"ruggen":[{"x_links":10,"x_rechts":40,"tekst":"X","artiest":"A","titel":"T","catalogusnummer":"","label":"","leesbaarheid":"goed"}]}' }] }; } } };
    }
  }
  zetSdkLader(async () => ({ default: NepAnthropic }));
  const r = await leesRuggen('sleutel', { base64: 'QUJD', breedte: 800, hoogte: 600 });
  assert.equal(r.length, 1);
  assert.equal(verzoek.model, 'claude-opus-5-5');
  assert.equal(verzoek.output_config.format.schema, RUGGEN_SCHEMA);
  assert.equal(verzoek.messages[0].content[0].type, 'image');
  await assert.rejects(leesRuggen('', { base64: 'QUJD', breedte: 800, hoogte: 600 }));
  await leesRuggen('sleutel', { base64: 'QUJD', breedte: 800, hoogte: 600 }, 'zuinig');
  assert.equal(verzoek.model, 'claude-haiku-5-5');
});

test('Herkenningsniveau kiest model; alleen waar het kan een terugval bij weigering', () => {
  assert.deepEqual(Object.keys(NIVEAUS), ['zuinig', 'gebalanceerd', 'beste']);
  const inhoud = [{ type: 'text', text: 'x' }];
  const zuinig = verzoekVoor('zuinig', inhoud, RUGGEN_SCHEMA);
  assert.equal(zuinig.model, 'claude-haiku-5-5');
  assert.equal(zuinig.fallbacks, undefined);
  assert.equal(zuinig.betas, undefined);
  const midden = verzoekVoor('gebalanceerd', inhoud, RUGGEN_SCHEMA);
  assert.equal(midden.model, 'claude-sonnet-5-5');
  assert.equal(midden.fallbacks, 'default');
  const beste = verzoekVoor('beste', inhoud, RUGGEN_SCHEMA);
  assert.equal(beste.model, 'claude-opus-5-5');
  assert.equal(beste.output_config.effort, 'medium');
  assert.equal(beste.output_config.format.schema, RUGGEN_SCHEMA);
  // Onbekende keuze: beste.
  assert.equal(verzoekVoor('raar', inhoud, RUGGEN_SCHEMA).model, 'claude-opus-5-5');
});

test('Als artifact gaat de herkenning via Claude zelf, met foto en schema in de opdracht', async () => {
  let opdracht;
  let opties;
  const sample = {
    limits: async () => ({ images: true }),
    json: async (o, opt) => { opdracht = o; opties = opt; return { ruggen: [{ x_links: 5, x_rechts: 30, tekst: 'A', artiest: 'A', titel: 'B', catalogusnummer: '', label: '', jaar: '1970', genre: 'Rock', leesbaarheid: 'goed' }] }; },
  };
  globalThis.LP_ARTIFACT = true;
  globalThis.claude = { use: async (naam) => (naam === 'sample' ? sample : null) };
  try {
    const blob = { soort: 'nep' };
    const r = await leesRuggen('', { blob, base64: 'x', breedte: 100, hoogte: 50 });
    assert.equal(r[0].genre, 'Rock');
    assert.equal(opties.images[0], blob);
    assert.match(opdracht, /JSON schema/);
    globalThis.claude = { use: async () => null };
    await assert.rejects(leesRuggen('', { blob, breedte: 100, hoogte: 50 }), /niet beschikbaar/);
  } finally {
    delete globalThis.LP_ARTIFACT;
    delete globalThis.claude;
  }
});

// ---------- Scan ----------
function nepDiscogs(resultaten) {
  return { zoek: async (g) => resultaten[g.titel] ?? [] };
}

test('Verwerken: overlap overslaan, rest achteraan in het vak, status per rug', async () => {
  let teller = 0;
  const platen = [{ id: 'oud', vakId: '1-2', positie: 4, rugTekst: 'BOWIE LOW', discogsId: 1 }];
  const ruggen = [
    { x_links: 0, x_rechts: 20, tekst: 'BOWIE LOW', artiest: 'David Bowie', titel: 'Low', catalogusnummer: '', label: '', leesbaarheid: 'goed' },
    { x_links: 20, x_rechts: 40, tekst: 'ENO ANOTHER GREEN WORLD', artiest: 'Brian Eno', titel: 'Another Green World', catalogusnummer: '', label: '', leesbaarheid: 'goed' },
    { x_links: 40, x_rechts: 60, tekst: '', artiest: '', titel: '', catalogusnummer: '', label: '', leesbaarheid: 'onleesbaar' },
  ];
  const foto = { id: 'f1' };
  const { nieuwe, overgeslagen } = await verwerkRuggen({
    foto,
    ruggen,
    vakId: '1-2',
    platen,
    discogs: nepDiscogs({ 'Another Green World': [{ id: 9, title: 'Eno* - Another Green World' }, { id: 10, title: 'Brian Eno - Another Green World' }] }),
    nieuwId: () => `n${teller++}`,
  });
  assert.equal(overgeslagen, 1);
  assert.equal(nieuwe.length, 2);
  assert.deepEqual(nieuwe.map((p) => p.positie), [5, 6]);
  assert.equal(nieuwe[0].discogsId, 10);
  assert.equal(nieuwe[0].status, 'herkend');
  assert.equal(nieuwe[1].status, 'onbekend');
  assert.equal(foto.ruggen[0].plaatId, 'oud');
  assert.equal(foto.ruggen[2].plaatId, 'n1');
});

// Echte namen: lijkt-op rekent met lettertweetallen, dus "Artiest1" en "Artiest2" lijken te veel.
const PLEK_NAMEN = [
  ['Miles Davis', 'Kind of Blue'],
  ['Kraftwerk', 'Autobahn'],
  ['Joni Mitchell', 'Blue'],
  ['Fela Kuti', 'Zombie'],
  ['Talking Heads', 'Remain in Light'],
  ['Nina Simone', 'Pastel Blues'],
  ['Can', 'Tago Mago'],
  ['Prince', 'Sign o the Times'],
  ['Portishead', 'Dummy'],
  ['Stevie Wonder', 'Innervisions'],
  ['Björk', 'Homogenic'],
];

// Een vak van tien platen op foto f0; de nieuwe foto is verschoven en iets kleiner.
function plekVak(handmatig = new Set()) {
  return Array.from({ length: 10 }, (_, k) => ({
    id: `p${k}`,
    vakId: '1-2',
    positie: k,
    fotoId: 'f0',
    rugBox: { x_links: 100 + 40 * k, x_rechts: 136 + 40 * k },
    rugTekst: handmatig.has(k) ? '' : `${PLEK_NAMEN[k][0]} ${PLEK_NAMEN[k][1]}`.toUpperCase(),
    artiest: PLEK_NAMEN[k][0],
    titel: PLEK_NAMEN[k][1],
    discogsId: 100 + k,
    status: 'herkend',
  }));
}

// Plaat k op de nieuwe foto: x' = 0,9 x - 250; onleesbaar als de rug leeg moet zijn.
function plekRug(k, leeg = false) {
  const x = 100 + 40 * k;
  const r = { x_links: Math.round(0.9 * x - 250), x_rechts: Math.round(0.9 * (x + 36) - 250), catalogusnummer: '', label: '' };
  if (leeg) return { ...r, tekst: '', artiest: '', titel: '', leesbaarheid: 'onleesbaar' };
  return { ...r, tekst: `${PLEK_NAMEN[k][0]} ${PLEK_NAMEN[k][1]}`.toUpperCase(), artiest: PLEK_NAMEN[k][0], titel: PLEK_NAMEN[k][1], leesbaarheid: 'goed' };
}

test('Foto erbij: een onleesbare rug tussen leesbare buren wordt aan zijn plek herkend', async () => {
  let teller = 0;
  // Plaat 6 is met de hand ingevuld en de nieuwe foto kan die rug niet lezen.
  const platen = plekVak(new Set([6]));
  const ruggen = [4, 5, 6, 7, 8, 9].map((k) => plekRug(k, k === 6));
  ruggen.push({ ...plekRug(10), tekst: 'NIEUW', artiest: 'Nieuw', titel: 'Plaat' });
  const foto = { id: 'f1' };
  const r = await verwerkRuggen({ foto, ruggen, vakId: '1-2', platen, discogs: nepDiscogs({}), nieuwId: () => `n${teller++}` });
  assert.equal(r.nieuwe.length, 1);
  assert.equal(r.nieuwe[0].titel, 'Plaat');
  assert.equal(r.opPlek, 6);
  assert.deepEqual(foto.ruggen.slice(0, 6).map((x) => x.plaatId), ['p4', 'p5', 'p6', 'p7', 'p8', 'p9']);
  assert.equal(r.nieuwe[0].positie, 10);
});

test('Foto erbij: zonder genoeg leesbare ankers wordt er niets op plek gekoppeld', async () => {
  let teller = 0;
  const platen = plekVak();
  const ruggen = [4, 5, 6].map((k) => plekRug(k, k !== 4));
  const r = await verwerkRuggen({ foto: { id: 'f1' }, ruggen, vakId: '1-2', platen, discogs: nepDiscogs({}), nieuwId: () => `n${teller++}` });
  assert.equal(r.opPlek, 0);
  assert.equal(r.nieuwe.length, 3);
});

test('Foto erbij: een leesbare rug die de plek tegenspreekt blijft een nieuwe plaat', async () => {
  let teller = 0;
  const platen = plekVak();
  const ruggen = [4, 5, 6, 7, 8, 9].map((k) => plekRug(k));
  ruggen[2] = { ...ruggen[2], tekst: 'HEEL ANDERS', artiest: 'Iemand Anders', titel: 'Iets Anders' };
  const r = await verwerkRuggen({ foto: { id: 'f1' }, ruggen, vakId: '1-2', platen, discogs: nepDiscogs({}), nieuwId: () => `n${teller++}` });
  assert.equal(r.nieuwe.length, 1);
  assert.equal(r.nieuwe[0].artiest, 'Iemand Anders');
  assert.equal(r.opPlek, 5);
});

test('Foto erbij: een reeks bijna gelijke titels schuift de plek niet op', async () => {
  let teller = 0;
  const platen = Array.from({ length: 8 }, (_, k) => ({
    id: `s${k}`, vakId: '1-2', positie: k, fotoId: 'f0',
    rugBox: { x_links: 100 + 40 * k, x_rechts: 136 + 40 * k },
    rugTekst: `BEETHOVEN SYMFONIE NR ${k + 1}`, artiest: 'Beethoven', titel: `Symfonie Nr ${k + 1}`, status: 'herkend',
  }));
  // Dezelfde foto, maar de eerste drie platen liggen buiten beeld en er komt een deel bij.
  const ruggen = [3, 4, 5, 6, 7, 8].map((k) => ({
    x_links: 100 + 40 * (k - 3), x_rechts: 136 + 40 * (k - 3), catalogusnummer: '', label: '',
    tekst: `BEETHOVEN SYMFONIE NR ${k + 1}`, artiest: 'Beethoven', titel: `Symfonie Nr ${k + 1}`, leesbaarheid: 'goed',
  }));
  const r = await verwerkRuggen({ foto: { id: 'f1' }, ruggen, vakId: '1-2', platen, discogs: nepDiscogs({}), nieuwId: () => `n${teller++}` });
  assert.equal(r.nieuwe.length, 1);
  assert.equal(r.nieuwe[0].titel, 'Symfonie Nr 9');
});

test('Identificeren zonder Discogs gaat af op de leesbaarheid en neemt jaar en genre over', async () => {
  const p = await identificeer({}, { artiest: 'A', titel: 'B', jaar: '1972', genre: 'Jazz', leesbaarheid: 'matig' }, null);
  assert.equal(p.status, 'twijfel');
  assert.equal(p.artiest, 'A');
  assert.equal(p.jaar, 1972);
  assert.deepEqual(p.genres, ['Jazz']);
});

test('Een kandidaat kiezen maakt de plaat herkend en klaar voor Discogs', () => {
  const p = kies({ id: 'x', status: 'twijfel', discogsInstanceId: 5 }, { discogsId: 3, artiest: 'A', titel: 'B', score: 0.5 });
  assert.equal(p.status, 'herkend');
  assert.equal(p.score, undefined);
  assert.deepEqual(teSynchroniseren([p, { status: 'herkend', discogsId: 4, discogsInstanceId: 8 }]), [p]);
});

test('Weergave: smalle ruggen worden aantikbaar door in te zoomen; veel onleesbaar geeft een teken', async () => {
  const { weergave } = await import('../js/scan.js');
  const smal = Array.from({ length: 90 }, (_, i) => ({ x_links: i * 20, x_rechts: i * 20 + 20, leesbaarheid: i % 3 ? 'onleesbaar' : 'goed' }));
  const w = weergave(smal, 2016, 370);
  assert.ok(w.zoom > 1 && w.zoom <= 4);
  assert.equal(w.teVer, true);
  const breed = Array.from({ length: 12 }, (_, i) => ({ x_links: i * 160, x_rechts: i * 160 + 160, leesbaarheid: 'goed' }));
  assert.deepEqual(weergave(breed, 2016, 370), { zoom: 1, teVer: false });
  assert.deepEqual(weergave([], 2016, 370), { zoom: 1, teVer: false });
});

// ---------- Kaften ----------
test('Kaften: telling per vak, filter op niet herkend, vaste kleur per artiest', async () => {
  const { telling, kaftenInVak, kaftKleur } = await import('../js/kaft.js');
  const platen = [
    { id: 'a', vakId: '0-0', positie: 2, status: 'herkend' },
    { id: 'b', vakId: '0-0', positie: 0, status: 'onbekend' },
    { id: 'c', vakId: '0-0', positie: 1, status: 'twijfel' },
    { id: 'd', vakId: '0-1', positie: 0, status: 'herkend' },
  ];
  assert.deepEqual(telling(platen, '0-0'), { herkend: 1, twijfel: 1, onbekend: 1, bezig: 0, totaal: 3 });
  assert.deepEqual(telling(platen), { herkend: 2, twijfel: 1, onbekend: 1, bezig: 0, totaal: 4 });
  assert.deepEqual(kaftenInVak(platen, '0-0').map((p) => p.id), ['b', 'c', 'a']);
  assert.deepEqual(kaftenInVak(platen, '0-0', true).map((p) => p.id), ['b', 'c']);
  // Een plaat die je net herkend hebt, blijft in het filter staan tot je het filter loslaat.
  platen[1].status = 'herkend';
  assert.deepEqual(kaftenInVak(platen, '0-0', true, new Set(['b'])).map((p) => p.id), ['b', 'c']);
  assert.equal(kaftKleur('Pink Floyd'), kaftKleur('Pink Floyd'));
  assert.match(kaftKleur(''), /^hsl\(/);
});

// ---------- Vakken ----------
test('Oud raster wordt een lijst met alleen de vakken waar platen in staan', () => {
  const kast = kastVan({ rijen: 4, kolommen: 4 });
  assert.equal(kast.vakken.length, 16);
  const platen = [{ id: 'a', vakId: '0-0' }, { id: 'b', vakId: '2-1' }];
  assert.deepEqual(ruimOp(kast, platen).vakken, [{ id: '0-0', naam: 'A1' }, { id: '2-1', naam: 'B3' }]);
});

test('Niets opgeslagen: een lege kast, zonder raster', () => {
  assert.deepEqual(kastVan(null), { vakken: [] });
  assert.deepEqual(ruimOp(kastVan(null), []), { vakken: [] });
});

test('Lege vakken in een nieuwe kast blijven bestaan; een vak van een plaat komt erbij', () => {
  const kast = { vakken: [{ id: 'v1', naam: 'Boven' }, { id: 'v2', naam: 'Onder' }] };
  const uit = ruimOp(kastVan(kast), [{ id: 'a', vakId: '1-0' }]);
  assert.deepEqual(uit.vakken.map((v) => v.naam), ['Boven', 'Onder', 'A2']);
});

test('Vak toevoegen, hernoemen en verwijderen', () => {
  let kast = { vakken: [] };
  assert.equal(voorstelNaam(kast), 'Vak 1');
  kast = nieuwVak(kast, 'v1', '');
  assert.equal(naamVan(kast, 'v1'), 'Vak 1');
  kast = nieuwVak(kast, 'v2', '  Jazz  ');
  assert.equal(naamVan(kast, 'v2'), 'Jazz');
  assert.equal(voorstelNaam(kast), 'Vak 3');
  kast = hernoemVak(kast, 'v1', 'Rock');
  assert.equal(naamVan(kast, 'v1'), 'Rock');
  assert.equal(hernoemVak(kast, 'v1', '   '), kast);
  kast = zonderVak(kast, 'v1');
  assert.deepEqual(kast.vakken, [{ id: 'v2', naam: 'Jazz' }]);
  assert.equal(naamVan(kast, '2-1'), 'B3');
});

test('Platen van een vak verhuizen achteraan in een ander vak', () => {
  const platen = [
    { id: 'a', vakId: 'v1', positie: 1 }, { id: 'b', vakId: 'v1', positie: 0, nietGezien: true },
    { id: 'c', vakId: 'v2', positie: 0 },
  ];
  const mee = verhuisVak(platen, 'v1', 'v2');
  assert.deepEqual(mee.map((p) => p.id), ['b', 'a']);
  assert.deepEqual(platen.map((p) => [p.id, p.vakId, p.positie]), [['a', 'v2', 2], ['b', 'v2', 1], ['c', 'v2', 0]]);
});

// ---------- Opslag ----------
// Een nagebootste artifact-database die, net als de echte, paden controleert:
// een lijst heeft een oneven aantal delen, een document een even aantal.
function strengeDb() {
  const geschreven = new Map();
  const delen = (pad) => pad.split('/').filter(Boolean).length;
  return {
    geschreven,
    collection(pad) {
      if (delen(pad) % 2 === 0) throw new Error(`db collection(): "${pad}" is een document`);
      return {
        get: async () => ({
          metadata: { fromCache: false },
          docs: [...geschreven]
            .filter(([k]) => k.startsWith(pad + '/') && delen(k) === delen(pad) + 1)
            .map(([, v]) => ({ data: () => Object.freeze({ ...v }) })),
        }),
      };
    },
    doc(pad) {
      if (delen(pad) % 2 === 1) throw new Error(`db doc(): "${pad}" is een lijst`);
      return {
        get: async () => ({ exists: geschreven.has(pad), data: () => (geschreven.has(pad) ? Object.freeze({ ...geschreven.get(pad) }) : undefined) }),
        set: async (v) => { geschreven.set(pad, v); },
        delete: async () => { geschreven.delete(pad); },
      };
    },
  };
}

test('Artifact-opslag: platen bewaren en terugladen met geldige paden', async () => {
  const { artifactOpslag } = await import('../js/opslag.js');
  const db = strengeDb();
  const o = artifactOpslag(db, 'u1');
  await o.bewaarVeel([{ id: 'a', titel: 'X' }, { id: 'b', titel: 'Y' }]);
  assert.equal(db.geschreven.size, 2);
  for (const k of db.geschreven.keys()) assert.ok(k.startsWith('data/users/u1/'), k);
  await o.verwijder('a');
  const alle = await o.alle();
  assert.deepEqual(alle, [{ id: 'b', titel: 'Y' }]);
  alle[0].titel = 'Z';
});

test('Artifact-opslag: de kast (vakken en namen) wordt ook bewaard', async () => {
  const { artifactOpslag } = await import('../js/opslag.js');
  const db = strengeDb();
  const o = artifactOpslag(db, 'u1');
  assert.equal(await o.haalKast(), null);
  await o.bewaarKast({ vakken: [{ id: 'v1', naam: 'Boven' }] });
  await o.bewaarVeel([{ id: 'a' }]);
  assert.deepEqual(await o.haalKast(), { vakken: [{ id: 'v1', naam: 'Boven' }] });
  assert.deepEqual(await o.alle(), [{ id: 'a' }]);
});

// ---------- Bijwerken ----------
// Na een nieuwe versie kon de browser een nieuwe index.html met een oude app.js uit
// zijn cache combineren (GitHub Pages: max-age=600). De app crashte bij het starten
// en de kast leek leeg, terwijl de platen er nog waren.
test('Servicewerker vraagt de server altijd naar de nieuwste versie', () => {
  const sw = fs.readFileSync('sw.js', 'utf8');
  assert.match(sw, /cache:\s*'no-cache'/);
});

test('Start de app niet, dan haalt de pagina de bestanden vers op en herlaadt', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const kop = html.slice(0, html.indexOf('</head>'));
  assert.match(kop, /__lpGestart/);
  assert.match(kop, /cache:\s*'reload'/);
  assert.match(kop, /location\.reload\(\)/);
  const app = fs.readFileSync('js/app.js', 'utf8');
  const start = app.slice(app.indexOf('function start()'));
  assert.match(start.slice(0, start.indexOf('\n}\n')), /window\.__lpGestart = true;/);
});

// ---------- Codestijl ----------
test('Geen code achter een //-commentaar', () => {
  const files = fs.readdirSync('js').filter((f) => f.endsWith('.js')).map((f) => 'js/' + f);
  const fout = [];
  for (const f of files) {
    fs.readFileSync(f, 'utf8').split('\n').forEach((regel, i) => {
      const m = /(^|[^:'"`\\/])\/\/(.*)$/.exec(regel);
      if (!m) return;
      const c = m[2];
      if (/[\w$]+\.[\w$.]+\s*(=|\+=|-=)\s*[^=\s][^;]*;/.test(c) || /[;{}]\s*$/.test(c) || /\b(const|let|return|if)\b.*[=(]/.test(c)) {
        fout.push(`${f}:${i + 1}: ${regel.trim().slice(0, 100)}`);
      }
    });
  }
  assert.deepEqual(fout, []);
});

// ---------- Randen in de foto ----------
import { vindRuggen, voegSamen, xOpHoogte, vindPieken } from '../js/ruggen.js';
import { rugBox } from '../js/scan.js';
import { STROKEN_SCHEMA } from '../js/herkenning.js';

// Een nagemaakte foto: schuine ruggen van wisselende breedte en grijswaarde.
function nepRuggen(breedte, hoogte, randen, helling) {
  const beeld = new Float32Array(breedte * hoogte);
  const midden = hoogte / 2;
  for (let y = 0; y < hoogte; y++) {
    for (let x = 0; x < breedte; x++) {
      // Welke rug: tel de randen links van dit punt, langs de helling teruggerekend.
      const x0 = x - helling * (y - midden);
      const nr = randen.filter((r) => r <= x0).length;
      beeld[y * breedte + x] = 60 + ((nr * 97) % 150);
    }
  }
  return beeld;
}

test('Randen: schuine ruggen worden op de juiste plek gevonden', () => {
  const randen = [40, 58, 71, 95, 110, 131, 149, 170, 184, 210, 228, 250];
  for (const helling of [0, 0.2, -0.15]) {
    const beeld = nepRuggen(300, 200, randen, helling);
    const r = vindRuggen(beeld, 300, 200, { bereik: { boven: 10, onder: 190 }, venster: 100, minAfstand: 5 });
    const gevonden = r.randen.map((x) => x.x);
    for (const verwacht of randen) {
      assert.ok(gevonden.some((x) => Math.abs(x - verwacht) <= 2), `rand ${verwacht} bij helling ${helling}: ${gevonden}`);
    }
    assert.ok(gevonden.length <= randen.length + 2, `te veel randen: ${gevonden.length}`);
    const middenRand = r.randen.find((x) => Math.abs(x.x - 131) <= 2);
    assert.ok(Math.abs(middenRand.helling - helling) <= 0.04, `helling ${middenRand.helling} i.p.v. ${helling}`);
  }
});

test('Randen: pieken houden afstand, de hoogste wint', () => {
  const p = new Float32Array(60);
  p[10] = 5; p[12] = 9; p[30] = 7; p[50] = 1;
  assert.deepEqual(vindPieken(p, 5), [12, 30, 50]);
});

test('Schuine rand: x op een andere hoogte', () => {
  assert.equal(xOpHoogte({ x: 100, helling: 0.25 }, 140, 100), 110);
});

const strook = (a, b) => ({ x_links: a, x_rechts: b, helling_links: 0.1, helling_rechts: 0.1 });
const lezing = (nr, soort, artiest = '', titel = '', leesbaarheid = 'goed') => ({ nr, soort, tekst: `${artiest} ${titel}`.trim(), artiest, titel, catalogusnummer: '', label: '', jaar: '', genre: '', leesbaarheid });

test('Stroken samenvoegen: geen plaat valt weg, delen plakken aan elkaar', () => {
  const stroken = [strook(0, 10), strook(10, 30), strook(30, 40), strook(40, 60)];
  const r = voegSamen(stroken, [
    lezing(1, 'geen_plaat'),
    lezing(2, 'plaat', 'Caravan', '', 'matig'),
    lezing(3, 'deel_van_vorige', '', 'In The Land Of Grey And Pink', 'goed'),
    lezing(4, 'plaat', 'Weather Report', '8:30'),
  ]);
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].x_links, r[0].x_rechts], [10, 40]);
  assert.equal(r[0].titel, 'In The Land Of Grey And Pink');
  assert.equal(r[0].leesbaarheid, 'goed');
  assert.equal(r[1].artiest, 'Weather Report');
  assert.equal(r[1].helling_links, 0.1);
  assert.equal(r[1].nr, undefined);
});

test('Stroken samenvoegen: twee ruggen in één strook en een vergeten strook', () => {
  const stroken = [strook(0, 20), strook(20, 30)];
  const r = voegSamen(stroken, [lezing(1, 'plaat', 'Cuby + Blizzards', 'Groeten Uit Grollo'), lezing(1, 'plaat', 'Frank Zappa', "Chunga's Revenge")]);
  assert.equal(r.length, 3);
  assert.deepEqual(r.map((x) => [x.x_links, x.x_rechts]), [[0, 10], [10, 20], [20, 30]]);
  assert.equal(r[1].artiest, 'Frank Zappa');
  assert.equal(r[2].leesbaarheid, 'onleesbaar');
});

test('Stroken samenvoegen: dezelfde plaat in twee buurstroken wordt één', () => {
  const r = voegSamen([strook(0, 10), strook(10, 20), strook(20, 30)], [
    lezing(1, 'plaat', 'Hubert Laws', 'Morning Star'),
    lezing(2, 'plaat', 'hubert laws', 'Morning Star '),
    lezing(3, 'plaat', 'Hubert Laws', 'Afro-Classic'),
  ]);
  assert.equal(r.length, 2);
  assert.equal(r[0].x_rechts, 20);
});

test('Rugbox bewaart de helling als die er is', () => {
  assert.deepEqual(rugBox({ x_links: 1, x_rechts: 5 }), { x_links: 1, x_rechts: 5 });
  assert.deepEqual(rugBox(strook(1, 5)), { x_links: 1, x_rechts: 5, helling_links: 0.1, helling_rechts: 0.1 });
});

test('Lezen per strook: twee beelden, strokenschema en ruggen op de plek uit de foto', async () => {
  let verzoek;
  class NepAnthropic {
    constructor() {
      this.beta = { messages: { create: async (v) => {
        verzoek = v;
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ stroken: [lezing(1, 'plaat', 'A', 'B'), lezing(2, 'geen_plaat'), lezing(3, 'plaat', 'C', 'D')] }) }] };
      } } };
    }
  }
  zetSdkLader(async () => ({ default: NepAnthropic }));
  const foto = { base64: 'QUJD', breedte: 800, hoogte: 600 };
  const stroken = { ruggen: [strook(5, 20), strook(20, 31), strook(31, 50)], blad: { base64: 'REVG' }, overzicht: { base64: 'R0hJ' } };
  const r = await leesRuggen('sleutel', foto, 'zuinig', stroken);
  assert.equal(verzoek.output_config.format.schema, STROKEN_SCHEMA);
  const beelden = verzoek.messages[0].content.filter((b) => b.type === 'image').map((b) => b.source.data);
  assert.deepEqual(beelden, ['R0hJ', 'REVG']);
  assert.match(verzoek.messages[0].content[2].text, /3 numbered strips/);
  assert.deepEqual(r.map((x) => [x.x_links, x.x_rechts, x.artiest]), [[5, 20, 'A'], [31, 50, 'C']]);
  // Te weinig stroken: het model zoekt zelf.
  await leesRuggen('sleutel', foto, 'zuinig', { ruggen: [strook(0, 1)], blad: {} });
  assert.notEqual(verzoek.output_config.format.schema, STROKEN_SCHEMA);
});

// ---------- Bak en panorama ----------
import { kaftStand, plekOpFoto, xOpFoto, sorteer } from '../js/kaft.js';

test('Bak: de voorste staat recht, erachter verder weg, ervoor omgeslagen', () => {
  const voor = kaftStand(0);
  const achter = kaftStand(2);
  const om = kaftStand(-1);
  assert.ok(achter.z < voor.z && achter.y < voor.y && achter.licht < voor.licht);
  assert.ok(om.draai < -70 && om.y > 0);
  assert.equal(kaftStand(-2), null);
  assert.equal(kaftStand(9), null);
  // Doorlopend: een klein stukje slepen geeft een kleine verandering.
  assert.ok(Math.abs(kaftStand(-0.01).draai - voor.draai) < 2);
  assert.ok(Math.abs(kaftStand(0.01).z - voor.z) < 1);
});

test('Panorama: van plek op de foto naar plek in de bak en terug', () => {
  const boxen = [{ x_links: 10, x_rechts: 30 }, { x_links: 30, x_rechts: 40 }, { x_links: 60, x_rechts: 80 }];
  assert.equal(plekOpFoto(boxen, 20), 0);
  assert.equal(plekOpFoto(boxen, 10), -0.5);
  assert.equal(plekOpFoto(boxen, 35), 1);
  assert.equal(plekOpFoto(boxen, 45), 1);
  assert.equal(plekOpFoto(boxen, 58), 2);
  assert.equal(plekOpFoto(boxen, 0), 0);
  assert.equal(plekOpFoto(boxen, 500), 2);
  assert.equal(xOpFoto(boxen, 0), 20);
  assert.equal(xOpFoto(boxen, 1.5), 52.5);
  assert.equal(xOpFoto(boxen, 7), 70);
});

test('Sorteren: nieuwste eerst, artiest zonder "the", leeg achteraan', () => {
  const p = (id, artiest, toegevoegd, jaar) => ({ id, artiest, titel: '', vakId: '0-0', positie: toegevoegd, toegevoegd, jaar });
  const lijst = [p('a', 'The Who', 1, 1971), p('b', '', 3, null), p('c', 'Caravan', 2, 1970)];
  assert.deepEqual(sorteer(lijst).map((x) => x.id), ['b', 'c', 'a']);
  assert.deepEqual(sorteer(lijst, 'artiest').map((x) => x.id), ['c', 'a', 'b']);
  assert.deepEqual(sorteer(lijst, 'jaar').map((x) => x.id), ['c', 'a', 'b']);
  assert.deepEqual(sorteer(lijst, 'plek').map((x) => x.id), ['a', 'c', 'b']);
});

test('Randen: ook de rug tegen de rand van de foto krijgt een strook', () => {
  const beeld = nepRuggen(300, 200, [60, 120, 180, 240], 0);
  const r = vindRuggen(beeld, 300, 200, { bereik: { boven: 10, onder: 190 }, venster: 100, minAfstand: 5 });
  const x = r.randen.map((a) => a.x);
  assert.equal(x[0], 0);
  assert.equal(x[x.length - 1], 299);
  assert.equal(x.length, 6);
});

// ---------- Samenvoegen en verwijderen ----------
import { plakPlaten, buurNa } from '../js/scan.js';

const plaat = (id, positie, status, extra = {}) => ({ id, vakId: '0-0', positie, status, fotoId: 'f', rugTekst: '', artiest: '', titel: '', ...extra });

test('Samenvoegen: de best herkende blijft en krijgt de rug over beide', () => {
  const boven = plaat('a', 4, 'onbekend', { rugBox: { x_links: 100, x_rechts: 112, helling_links: 0.2, helling_rechts: 0.21 }, rugTekst: 'CBS 6', favoriet: true });
  const onder = plaat('b', 5, 'herkend', { rugBox: { x_links: 112, x_rechts: 130, helling_links: 0.22, helling_rechts: 0.23 }, rugTekst: '5555 Santana', artiest: 'Santana', titel: 'Abraxas' });
  const { blijft, weg } = plakPlaten(boven, onder);
  assert.equal(blijft.id, 'b');
  assert.equal(weg.id, 'a');
  assert.deepEqual(blijft.rugBox, { x_links: 100, x_rechts: 130, helling_links: 0.2, helling_rechts: 0.23 });
  assert.equal(blijft.positie, 4);
  assert.equal(blijft.rugTekst, 'CBS 6 5555 Santana');
  assert.equal(blijft.favoriet, true);
});

test('Samenvoegen: bij gelijke status wint de plaat met een titel, anders de linker', () => {
  assert.equal(plakPlaten(plaat('a', 1, 'onbekend'), plaat('b', 2, 'onbekend', { titel: 'X' })).blijft.id, 'b');
  assert.equal(plakPlaten(plaat('b', 2, 'twijfel'), plaat('a', 1, 'twijfel')).blijft.id, 'a');
});

test('Samenvoegen: ruggen van verschillende foto\'s blijven los', () => {
  const a = plaat('a', 1, 'herkend', { rugBox: { x_links: 10, x_rechts: 20 } });
  const b = plaat('b', 2, 'onbekend', { fotoId: 'g', rugBox: { x_links: 0, x_rechts: 5 } });
  assert.deepEqual(plakPlaten(a, b).blijft.rugBox, { x_links: 10, x_rechts: 20 });
});

test('Na verwijderen blijf je op dezelfde plek in het vak', () => {
  const lijst = [plaat('a', 0, 'herkend'), plaat('b', 1, 'herkend'), plaat('c', 2, 'herkend')];
  assert.equal(buurNa(lijst, 'b').id, 'c');
  assert.equal(buurNa(lijst, 'c').id, 'b');
  assert.equal(buurNa([lijst[0]], 'a'), null);
});

// ---------- Opnieuw scannen en verhuizen ----------
import { vergelijkVak, lijktOp, zoekVerhuisd } from '../js/verhuis.js';

const bekend = (id, artiest, titel, extra = {}) => ({ id, vakId: '0-0', positie: 0, status: artiest ? 'herkend' : 'onbekend', artiest, titel, rugTekst: [artiest, titel].join(' ').trim(), ...extra });
const gelezen = (artiest, titel, extra = {}) => ({ artiest, titel, tekst: [artiest, titel].join(' ').trim(), catalogusnummer: '', leesbaarheid: artiest || titel ? 'goed' : 'onleesbaar', ...extra });

test('Lijkt op: zelfde plaat ook met iets andere schrijfwijze of alleen het catalogusnummer', () => {
  assert.ok(lijktOp(bekend('a', 'Frank Zappa', "Chunga's Revenge"), gelezen('Zappa', 'Chungas Revenge')) >= 0.8);
  assert.ok(lijktOp(bekend('a', 'Caravan', 'In The Land Of Grey And Pink', { catno: 'SDL 1' }), gelezen('', '', { catalogusnummer: 'SDL-1' })) >= 0.8);
  assert.ok(lijktOp(bekend('a', 'Caravan', 'Waterloo Lily'), gelezen('Caravan', 'For Girls Who Grow Plump In The Night')) < 0.8);
});

test('Opnieuw scannen: zelfde platen herkend, ook verschoven; nieuwe en weggehaalde gevonden', () => {
  const oud = [bekend('a', 'Caravan', 'Waterloo Lily'), bekend('b', 'Soft Machine', 'Bundles'), bekend('c', 'Weather Report', '8:30'), bekend('d', 'Hubert Laws', 'Morning Star')];
  const lezingen = [gelezen('Soft Machine', 'Bundles'), gelezen('Caravan', 'Waterloo Lily'), gelezen('Herman Brood', 'Shpritsz'), gelezen('Hubert Laws', 'Morning Star')];
  const { uitkomst, nietGezien } = vergelijkVak(oud, lezingen);
  assert.deepEqual(uitkomst.map((u) => [u.soort, u.plaat?.id ?? null]), [['zelfde', 'b'], ['zelfde', 'a'], ['nieuw', null], ['zelfde', 'd']]);
  assert.deepEqual(nietGezien.map((p) => p.id), ['c']);
});

test('Opnieuw scannen: een onleesbare plaat blijft dezelfde plaat (ook als hij nu leesbaar is)', () => {
  const oud = [bekend('a', 'Caravan', 'Waterloo Lily'), bekend('x', '', ''), bekend('y', '', ''), bekend('b', 'Soft Machine', 'Bundles')];
  const lezingen = [gelezen('Caravan', 'Waterloo Lily'), gelezen('', ''), gelezen('Gong', 'Angels Egg'), gelezen('Soft Machine', 'Bundles')];
  const { uitkomst, nietGezien } = vergelijkVak(oud, lezingen);
  assert.deepEqual(uitkomst.map((u) => u.plaat?.id ?? null), ['a', 'x', 'y', 'b']);
  assert.equal(nietGezien.length, 0);
});

test('Opnieuw scannen: twee leesbare, verschillende platen worden niet aan elkaar gekoppeld', () => {
  const oud = [bekend('a', 'Caravan', 'Waterloo Lily'), bekend('x', 'Gong', 'Angels Egg'), bekend('b', 'Soft Machine', 'Bundles')];
  const lezingen = [gelezen('Caravan', 'Waterloo Lily'), gelezen('Can', 'Tago Mago'), gelezen('Soft Machine', 'Bundles')];
  const { uitkomst, nietGezien } = vergelijkVak(oud, lezingen);
  assert.equal(uitkomst[1].soort, 'nieuw');
  assert.deepEqual(nietGezien.map((p) => p.id), ['x']);
});

test('Opnieuw scannen: een plaat uit een ander vak is verhuisd, niet nieuw; uit de kast gaat voor', () => {
  const elders = [bekend('z1', 'Can', 'Tago Mago', { vakId: '1-1' }), bekend('z2', 'Can', 'Tago Mago', { vakId: '2-2', eruit: 123 })];
  const { uitkomst } = vergelijkVak([], [gelezen('Can', 'Tago Mago'), gelezen('', '')], elders);
  assert.deepEqual(uitkomst.map((u) => [u.soort, u.plaat?.id ?? null]), [['verhuisd', 'z2'], ['nieuw', null]]);
});

test('Extra foto: ruggen uit een ander vak gevonden', () => {
  const m = zoekVerhuisd([gelezen('Can', 'Tago Mago'), gelezen('Gong', 'You')], [bekend('z', 'Can', 'Tago Mago', { vakId: '1-1' })]);
  assert.deepEqual([...m.entries()].map(([i, p]) => [i, p.id]), [[0, 'z']]);
});

// ---------- Verplaatsen, uit de kast, gedraaid ----------
import { plaatsIn } from '../js/kast.js';
import { draai, terugOpPlek, meestGedraaid, telling } from '../js/kaft.js';

test('Plaatsen: voor of na een plaat in een ander vak, oude plek op de foto vergeten', () => {
  const platen = [
    { id: 'a', vakId: '0-0', positie: 0 }, { id: 'b', vakId: '0-0', positie: 1 },
    { id: 'm', vakId: '1-1', positie: 5, fotoId: 'f', rugBox: { x_links: 1, x_rechts: 2 }, eruit: 9, nietGezien: true },
  ];
  const m = platen[2];
  plaatsIn(platen, m, '0-0', 'b', 'voor');
  assert.deepEqual(platenInVak(platen, '0-0').map((p) => p.id), ['a', 'm', 'b']);
  assert.equal(m.rugBox, undefined);
  assert.equal(m.eruit, null);
  assert.equal(m.nietGezien, false);
  plaatsIn(platen, m, '0-0', 'b', 'na');
  assert.deepEqual(platenInVak(platen, '0-0').map((p) => p.id), ['a', 'b', 'm']);
  plaatsIn(platen, m, '2-0', null, 'na');
  assert.deepEqual(platenInVak(platen, '2-0').map((p) => p.id), ['m']);
});

test('Niet gezien: telt niet mee in het vak en staat niet in de bak', () => {
  const platen = [{ id: 'a', vakId: '0-0', positie: 0, status: 'herkend' }, { id: 'b', vakId: '0-0', positie: 1, status: 'herkend', nietGezien: true }];
  assert.deepEqual(platenInVak(platen, '0-0').map((p) => p.id), ['a']);
  assert.equal(telling(platen, '0-0').totaal, 1);
  assert.equal(telling(platen).totaal, 2);
});

test('Draaien: uit de kast, teller omhoog, terugzetten op zijn plek; lijst meest gedraaid', () => {
  const a = { id: 'a' };
  const b = { id: 'b', gedraaid: 2 };
  draai(a, 1000);
  assert.equal(a.eruit, 1000);
  assert.equal(a.gedraaid, 1);
  assert.equal(a.laatstGedraaid, 1000);
  draai(b, 2000);
  terugOpPlek(b);
  assert.equal(b.eruit, null);
  assert.equal(b.gedraaid, 3);
  assert.deepEqual(meestGedraaid([a, b, { id: 'c' }]).map((p) => p.id), ['b', 'a']);
});

test('Verwerken opnieuw: bekende platen houden hun gegevens, verhuisde komen mee, weggehaalde niet gezien', async () => {
  const { verwerkOpnieuw } = await import('../js/scan.js');
  const platen = [
    bekend('a', 'Caravan', 'Waterloo Lily', { positie: 0, favoriet: true, discogsId: 7 }),
    bekend('c', 'Weather Report', '8:30', { positie: 1 }),
    bekend('z', 'Can', 'Tago Mago', { vakId: '3-3', positie: 4, eruit: 5 }),
  ];
  const ruggen = [
    { x_links: 0, x_rechts: 10, ...gelezen('Can', 'Tago Mago') },
    { x_links: 10, x_rechts: 20, ...gelezen('Caravan', 'Waterloo Lily') },
    { x_links: 20, x_rechts: 30, ...gelezen('Gong', 'You') },
  ];
  let n = 0;
  const foto = { id: 'f2' };
  const r = await verwerkOpnieuw({ foto, ruggen, vakId: '0-0', platen, discogs: null, nieuwId: () => `n${n++}` });
  assert.deepEqual(r.verhuisd.map((p) => p.id), ['z']);
  assert.deepEqual(r.bijgewerkt.map((p) => p.id), ['a']);
  assert.deepEqual(r.nietGezien.map((p) => p.id), ['c']);
  assert.equal(r.nieuwe.length, 1);
  const z = platen[2];
  assert.deepEqual([z.vakId, z.positie, z.eruit, z.fotoId, z.verhuisdVan], ['0-0', 0, null, 'f2', '3-3']);
  assert.equal(platen[0].favoriet, true);
  assert.equal(platen[0].positie, 1);
  assert.equal(r.nieuwe[0].artiest, 'Gong');
  assert.deepEqual(foto.ruggen.map((x) => x.plaatId), ['z', 'a', 'n0']);
});

test('Verwerken extra foto: een plaat uit een ander vak verhuist in plaats van dubbel te komen', async () => {
  const platen = [bekend('z', 'Can', 'Tago Mago', { vakId: '3-3', positie: 4 })];
  const ruggen = [{ x_links: 0, x_rechts: 10, ...gelezen('Can', 'Tago Mago') }, { x_links: 10, x_rechts: 20, ...gelezen('', '') }];
  const r = await verwerkRuggen({ foto: { id: 'f' }, ruggen, vakId: '0-0', platen, discogs: null, nieuwId: () => 'n' });
  assert.deepEqual(r.verhuisd.map((p) => p.id), ['z']);
  assert.equal(r.nieuwe.length, 1);
  assert.equal(platen[0].vakId, '0-0');
});

test('Opnieuw scannen: een binnen het vak verplaatste plaat breekt het koppelen van onleesbare platen niet', () => {
  const oud = [bekend('a', 'Caravan', 'Waterloo Lily'), bekend('x', '', ''), bekend('b', 'Soft Machine', 'Bundles'), bekend('m', 'Can', 'Tago Mago')];
  const lezingen = [gelezen('Caravan', 'Waterloo Lily'), gelezen('Can', 'Tago Mago'), gelezen('', ''), gelezen('Soft Machine', 'Bundles')];
  const { uitkomst, nietGezien } = vergelijkVak(oud, lezingen);
  assert.deepEqual(uitkomst.map((u) => u.plaat?.id ?? null), ['a', 'm', 'x', 'b']);
  assert.equal(nietGezien.length, 0);
});

// ---------- Digitaal draaien ----------
test('Digitaal draaien telt mee, maar de plaat blijft in de kast; binnen een half uur niet dubbel', () => {
  const p = { id: 'a', gedraaid: 2 };
  assert.equal(draaiDigitaal(p, 1000), true);
  assert.equal(p.gedraaid, 3);
  assert.equal(p.gedraaidDigitaal, 1);
  assert.equal(p.eruit, undefined);
  assert.equal(draaiDigitaal(p, 1000 + DIGITAAL_PAUZE - 1), false);
  assert.equal(p.gedraaid, 3);
  assert.equal(draaiDigitaal(p, 1000 + DIGITAAL_PAUZE), true);
  assert.equal(aantalGedraaid(p), 4);
  assert.equal(aantalGedraaid(p, 'plaat'), 2);
  assert.equal(aantalGedraaid(p, 'digitaal'), 2);
});

test('Meest gedraaid per soort: alles, alleen de plaat, alleen digitaal', () => {
  const a = { id: 'a', gedraaid: 5, laatstGedraaid: 1 };
  const b = { id: 'b', gedraaid: 4, gedraaidDigitaal: 4, laatstGedraaid: 2, laatstDigitaal: 2 };
  const c = { id: 'c', gedraaid: 3, gedraaidDigitaal: 1, laatstGedraaid: 3, laatstDigitaal: 3 };
  assert.deepEqual(meestGedraaidSoort([a, b, c]).map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(meestGedraaidSoort([a, b, c], 20, 'plaat').map((p) => p.id), ['a', 'c']);
  assert.deepEqual(meestGedraaidSoort([a, b, c], 20, 'digitaal').map((p) => p.id), ['b', 'c']);
});

test('Een ander album kiezen wist de Spotify-koppeling; een andere persing van een zelf gekozen album niet', () => {
  const p = { masterId: 7, spotify: { album: 'x', handmatig: true } };
  kies(p, { discogsId: 2, masterId: 7 });
  assert.equal(p.spotify.album, 'x');
  kies(p, { discogsId: 3, masterId: 8 });
  assert.equal(p.spotify, undefined);
  const q = { masterId: 7, spotify: { album: 'y' } };
  kies(q, { discogsId: 2, masterId: 7 });
  assert.equal(q.spotify, undefined);
});

// ---------- Spotify ----------
test('PKCE: challenge volgens het voorbeeld uit RFC 7636', async () => {
  assert.equal(await sp.challengeVan('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  const v = sp.willekeurig();
  assert.equal(v.length, 64);
  assert.match(v, /^[A-Za-z0-9._~-]+$/);
});

test('Spotify: redirect op de site is precies het adres uit het dashboard', () => {
  assert.equal(sp.redirectVoor(new URL('https://bmerkus-web.github.io/LPcollector/index.html')), sp.REDIRECT_SITE);
  assert.equal(sp.redirectVoor(new URL('http://127.0.0.1:8768/index.html')), 'http://127.0.0.1:8768/');
  const u = new URL(sp.inlogUrl({ redirect: sp.REDIRECT_SITE, challenge: 'c', state: 's' }));
  assert.equal(u.searchParams.get('client_id'), sp.CLIENT_ID);
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('redirect_uri'), sp.REDIRECT_SITE);
  assert.equal(u.searchParams.get('scope'), 'user-read-private playlist-modify-private');
});

test('Spotify: titels vergelijken zonder remaster, deluxe of jaartal', () => {
  assert.equal(sp.normTitel('Animals - 2018 Remix'), 'animals');
  assert.equal(sp.normTitel('Rumours (Super Deluxe)'), 'rumours');
  assert.equal(sp.normTitel('Wish You Were Here - Remastered 2011'), 'wish you were here');
  assert.equal(sp.normTitel('Live - At The Apollo'), 'live at the apollo');
  assert.equal(sp.normArtiest('Herman Brood & His Wild Romance'), 'herman brood and his wild romance');
  assert.equal(sp.normArtiest('Nirvana (2)'), 'nirvana');
});

test('Spotify: het passende album kiezen, geen verzamelaar of andere artiest', () => {
  const al = (name, artiest, type = 'album', datum = '1977-01-23') => ({ id: name + artiest + type, name, artists: [{ name: artiest }], album_type: type, release_date: datum });
  const lijst = [
    al('The Best Of Pink Floyd', 'Pink Floyd', 'compilation'),
    al('Animals', 'Animal Collective'),
    al('Animals (2018 Remix)', 'Pink Floyd', 'album', '2018-09-28'),
    al('Animals', 'Pink Floyd'),
  ];
  assert.equal(sp.kiesAlbum(lijst, { artiest: 'Pink Floyd', titel: 'Animals', jaar: 1977 }).id, 'AnimalsPink Floydalbum');
  assert.equal(sp.kiesAlbum([al('Dark Side Of The Moon', 'Pink Floyd')], { artiest: 'Pink Floyd', titel: 'Animals' }), null);
  assert.equal(sp.kiesAlbum([al('Animals', 'Muse')], { artiest: 'Pink Floyd', titel: 'Animals' }), null);
  assert.ok(sp.kiesAlbum([al('Shpritsz', 'Herman Brood & His Wild Romance')], { artiest: 'Herman Brood & His Wild Romance', titel: 'Shpritsz' }));
  assert.ok(sp.kiesAlbum([al('Autobahn (2009 Remaster)', 'Kraftwerk')], { artiest: 'Kraftwerk', titel: 'Autobahn' }));
});

test('Spotify: nummers koppelen op naam, en anders op volgorde bij evenveel nummers', () => {
  assert.deepEqual(sp.koppelNummers(['Pigs On The Wing (Part One)', 'Dogs', 'Sheep'], ['Pigs on the Wing 1 - 2018 Remix', 'Dogs - 2018 Remix', 'Sheep']), [0, 1, 2]);
  assert.deepEqual(sp.koppelNummers(['A', 'B', 'Onbekend'], ['B', 'A', 'Iets anders']), [1, 0, 2]);
  assert.deepEqual(sp.koppelNummers(['A', 'B'], ['A', 'X', 'Y']), [0, -1]);
});

test('Elders: Apple-resultaten als albums, YouTube uit Discogs en zoeklinks', () => {
  const albums = sp.appleAlsAlbums({ results: [{ collectionName: 'Shpritsz', artistName: 'Herman Brood', collectionViewUrl: 'https://music.apple.com/x', releaseDate: '1978-01-01' }] });
  assert.equal(sp.kiesAlbum(albums, { artiest: 'Herman Brood', titel: 'Shpritsz' }).url, 'https://music.apple.com/x');
  assert.deepEqual(sp.videosVan({ videos: [{ uri: 'https://www.youtube.com/watch?v=1' }, { uri: 'https://vimeo.com/2' }] }), ['https://www.youtube.com/watch?v=1']);
  const links = sp.zoekLinks('Herman Brood', 'Shpritsz');
  assert.deepEqual(links.map((l) => l.dienst), ['spotify', 'youtubeMusic', 'deezer', 'bandcamp']);
  assert.ok(links.every((l) => l.url.includes('Herman%20Brood%20Shpritsz')));
});

test('Elders zoeken: het passende album bij Apple Music', async () => {
  const nep = async () => ({ ok: true, json: async () => ({ results: [
    { collectionName: 'Greatest Hits', artistName: 'Herman Brood & His Wild Romance', collectionType: 'Compilation', collectionViewUrl: 'https://music.apple.com/nl/album/2?uo=4' },
    { collectionName: 'Shpritsz', artistName: 'Herman Brood & His Wild Romance', collectionViewUrl: 'https://music.apple.com/nl/album/shpritsz/1?uo=4' },
  ] }) });
  assert.deepEqual(await sp.zoekElders({ artiest: 'Herman Brood & His Wild Romance', titel: 'Shpritsz' }, nep), [{ dienst: 'appleMusic', url: 'https://music.apple.com/nl/album/shpritsz/1' }]);
  const leeg = async () => ({ ok: true, json: async () => ({ results: [] }) });
  assert.deepEqual(await sp.zoekElders({ artiest: 'X', titel: 'Y' }, leeg), []);
});

test('Elders zoeken: niet gevonden op naam, dan in de albums van de artiest', async () => {
  const urls = [];
  const nep = async (url) => {
    urls.push(url);
    const u = new URL(url);
    if (u.pathname === '/lookup') return { ok: true, json: async () => ({ results: [{ wrapperType: 'artist', artistName: 'Pink Floyd' }, { collectionName: 'Animals', artistName: 'Pink Floyd', collectionViewUrl: 'https://music.apple.com/nl/album/animals/9?uo=4' }] }) };
    if (u.searchParams.get('entity') === 'musicArtist') return { ok: true, json: async () => ({ results: [{ artistName: 'Pink Floyd', artistId: 487143 }] }) };
    return { ok: true, json: async () => ({ results: [{ collectionName: 'Meddle', artistName: 'Pink Floyd', collectionViewUrl: 'https://music.apple.com/x' }] }) };
  };
  assert.deepEqual(await sp.zoekElders({ artiest: 'Pink Floyd', titel: 'Animals' }, nep), [{ dienst: 'appleMusic', url: 'https://music.apple.com/nl/album/animals/9' }]);
  assert.equal(new URL(urls[2]).searchParams.get('id'), '487143');
});

function spotifyOpslag(token = null) {
  const o = { token, pkce: null };
  return { o, haal: () => o.token, bewaar: (t) => { o.token = t; }, haalPkce: () => o.pkce, bewaarPkce: (v) => { o.pkce = v; } };
}

test('Spotify: inloggen afronden, token vernieuwen en zoeken met het nieuwe token', async () => {
  const opslag = spotifyOpslag();
  const verzoeken = [];
  const nep = async (url, init = {}) => {
    verzoeken.push({ url, init });
    if (url.endsWith('/api/token')) {
      const velden = new URLSearchParams(init.body);
      if (velden.get('grant_type') === 'authorization_code') return { ok: true, json: async () => ({ access_token: 'A1', refresh_token: 'R1', expires_in: 3600, scope: 'user-read-private' }) };
      return { ok: true, json: async () => ({ access_token: 'A2', expires_in: 3600 }) };
    }
    if (init.headers.Authorization === 'Bearer A1') return { ok: false, status: 401, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ albums: { items: [{ id: 'p', name: 'Animals', artists: [{ name: 'Pink Floyd' }], album_type: 'album' }] } }) };
  };
  const s = new sp.Spotify(opslag, nep);
  assert.equal(s.gekoppeld, false);
  const url = new URL(await s.begin(sp.REDIRECT_SITE, 'plaat1'));
  const state = url.searchParams.get('state');
  await assert.rejects(s.rondAf(new URLSearchParams({ code: 'c', state: 'fout' })));
  await s.begin(sp.REDIRECT_SITE, 'plaat1');
  const goed = opslag.o.pkce.state;
  assert.notEqual(goed, state);
  assert.equal(await s.rondAf(new URLSearchParams({ code: 'c', state: goed })), 'plaat1');
  const ruil = new URLSearchParams(verzoeken.find((v) => v.url.endsWith('/api/token')).init.body);
  assert.equal(ruil.get('code_verifier').length, 64);
  assert.equal(ruil.get('client_id'), sp.CLIENT_ID);
  assert.equal(s.gekoppeld, true);
  const album = await s.vindAlbum({ artiest: 'Pink Floyd', titel: 'Animals' });
  assert.equal(album.id, 'p');
  assert.equal(opslag.o.token.toegang, 'A2');
  assert.equal(opslag.o.token.ververs, 'R1');
  const zoek = new URL(verzoeken.at(-1).url);
  assert.equal(zoek.searchParams.get('q'), 'album:Animals artist:Pink Floyd');
  // market=from_token geeft sinds eind 2026 "403 Insufficient client scope".
  assert.equal(zoek.searchParams.get('market'), 'NL');
});

test('Spotify: een ongeldig ververstoken ontkoppelt', async () => {
  const opslag = spotifyOpslag({ toegang: 'oud', ververs: 'R', verloopt: 0 });
  const s = new sp.Spotify(opslag, async () => ({ ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) }));
  await assert.rejects(s.zoekAlbums('a', 'b'));
  assert.equal(s.gekoppeld, false);
});

test('Spotify: een fout toont de uitleg van Spotify (bv. bij 403)', async () => {
  const opslag = spotifyOpslag({ toegang: 'A', ververs: 'R', verloopt: Date.now() + 3600000 });
  const s = new sp.Spotify(opslag, async () => ({ ok: false, status: 403, json: async () => ({ error: { status: 403, message: 'Active premium subscription required for the owner of the app.' } }) }));
  await assert.rejects(s.zoekAlbums('a', 'b'), /403.*premium subscription required/);
});

test('Spotify-link plakken: album-id uit een gedeelde link, ook met tekst eromheen', () => {
  assert.equal(sp.spotifyIdVan('https://open.spotify.com/album/4LH4d3cOWNNsVw41Gqt2kv?si=abc'), '4LH4d3cOWNNsVw41Gqt2kv');
  assert.equal(sp.spotifyIdVan('Kijk: https://open.spotify.com/intl-nl/album/1dHyd8ZgpyUBuCYp5YyK8Z'), '1dHyd8ZgpyUBuCYp5YyK8Z');
  assert.equal(sp.spotifyIdVan('spotify:album:1dHyd8ZgpyUBuCYp5YyK8Z'), '1dHyd8ZgpyUBuCYp5YyK8Z');
  assert.equal(sp.spotifyIdVan('https://open.spotify.com/track/1dHyd8ZgpyUBuCYp5YyK8Z'), null);
  assert.equal(sp.spotifyIdVan('Work Out'), null);
});

test('Spotify: een token zonder scope (van voor eind 2026) vraagt om opnieuw koppelen', () => {
  assert.equal(new sp.Spotify(spotifyOpslag({ toegang: 'A', ververs: 'R', verloopt: 0 })).gekoppeld, false);
  assert.equal(new sp.Spotify(spotifyOpslag({ toegang: 'A', ververs: 'R', verloopt: 0, scope: 'user-read-private' })).gekoppeld, true);
});

// ---------- OpenAI en kosten ----------
test('OpenAI: verzoek met foto als data-URL, strikt JSON-schema en redeneerniveau', () => {
  const v = openaiVerzoek('gpt-6-luna', [{ beeld: 'QUJD' }, { tekst: 'lees' }], RUGGEN_SCHEMA);
  assert.equal(v.model, 'gpt-6-luna');
  assert.deepEqual(v.input[0].content[0], { type: 'input_image', image_url: 'data:image/jpeg;base64,QUJD', detail: 'high' });
  assert.deepEqual(v.input[0].content[1], { type: 'input_text', text: 'lees' });
  assert.equal(v.text.format.type, 'json_schema');
  assert.equal(v.text.format.strict, true);
  assert.equal(v.text.format.schema, RUGGEN_SCHEMA);
  assert.equal(v.reasoning.effort, 'medium');
  assert.equal(v.store, false);
  assert.deepEqual(Object.keys(OPENAI_MODELLEN), ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.2-sol', 'gpt-6.3-astra']);
  assert.equal(aanbiederVan('gpt-6.2-sol'), 'openai');
  assert.equal(aanbiederVan('zuinig'), 'claude');
});

test('OpenAI: schema\'s zijn geschikt voor strict (alles verplicht, geen extra velden)', () => {
  const controleer = (schema) => {
    if (schema.type === 'object') {
      assert.equal(schema.additionalProperties, false);
      assert.deepEqual([...schema.required].sort(), Object.keys(schema.properties).sort());
      Object.values(schema.properties).forEach(controleer);
    }
    if (schema.type === 'array') controleer(schema.items);
  };
  [RUGGEN_SCHEMA, STROKEN_SCHEMA, HOES_SCHEMA].forEach(controleer);
});

test('OpenAI: antwoord lezen, weigering en afgebroken antwoord', () => {
  const ok = { status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: '{"ruggen":[]}' }] }] };
  assert.deepEqual(leesOpenAI(ok), { ruggen: [] });
  assert.throws(() => leesOpenAI({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'nee' }] }] }), /geweigerd/);
  assert.throws(() => leesOpenAI({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [] }), /afgebroken/);
  assert.throws(() => leesOpenAI({ status: 'completed', output: [] }), /Leeg/);
});

test('Kosten uit het gebruik: Claude en OpenAI, met cache en onbekend model', () => {
  const c = kostenVan('claude-opus-5-5', { input_tokens: 5000, output_tokens: 10000, cache_read_input_tokens: 0 });
  assert.equal(c.invoer, 5000);
  assert.equal(c.uitvoer, 10000);
  assert.ok(Math.abs(c.dollar - (5000 * 4 + 10000 * 20) / 1e6) < 1e-9);
  // OpenAI: input_tokens telt de gecachte mee.
  const o = kostenVan('gpt-6.2-sol-2026-11-01', { input_tokens: 3000, input_tokens_details: { cached_tokens: 1000 }, output_tokens: 2000 });
  assert.ok(Math.abs(o.dollar - (2000 * 2 + 1000 * 0.1 + 2000 * 10) / 1e6) < 1e-9);
  assert.equal(o.model, 'gpt-6.2-sol');
  assert.equal(kostenVan('gpt-6-luna', { input_tokens: 1e6, output_tokens: 1e6 }).dollar, 0.6);
  assert.equal(kostenVan('iets-anders', { input_tokens: 10, output_tokens: 10 }).dollar, null);
});

test('OpenAI: ruggen lezen via fetch, kosten gemeld, fouten in gewone taal', async () => {
  const verzoeken = [];
  const gemeld = [];
  zetKostenTeller((k) => gemeld.push(k));
  zetFetch(async (url, init) => {
    verzoeken.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ model: 'gpt-6-luna', status: 'completed', usage: { input_tokens: 1200, output_tokens: 800 }, output: [{ type: 'message', content: [{ type: 'output_text', text: '{"ruggen":[{"x_links":10,"x_rechts":40,"tekst":"X","artiest":"A","titel":"T","catalogusnummer":"","label":"","jaar":"","genre":"","leesbaarheid":"goed"}]}' }] }] }) };
  });
  try {
    const r = await leesRuggen({ claude: '', openai: 'sk-test' }, { base64: 'QUJD', breedte: 800, hoogte: 600 }, 'gpt-6-luna');
    assert.equal(r.length, 1);
    assert.equal(verzoeken[0].url, 'https://api.openai.com/v1/responses');
    assert.equal(verzoeken[0].init.headers.Authorization, 'Bearer sk-test');
    assert.equal(JSON.parse(verzoeken[0].init.body).model, 'gpt-6-luna');
    assert.equal(gemeld[0].model, 'gpt-6-luna');
    assert.equal(gemeld[0].soort, 'ruggen');
    assert.ok(gemeld[0].dollar > 0);
    await assert.rejects(leesRuggen({ claude: 'x', openai: '' }, { base64: 'Q', breedte: 1, hoogte: 1 }, 'gpt-6-luna'), /OpenAI API-sleutel/);
    zetFetch(async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'Incorrect API key' } }) }));
    await assert.rejects(leesHoes({ openai: 'fout' }, { base64: 'Q' }, 'gpt-6-luna'), /klopt niet/);
    zetFetch(async () => ({ ok: false, status: 429, json: async () => ({ error: { code: 'insufficient_quota', message: 'quota' } }) }));
    await assert.rejects(leesHoes({ openai: 'k' }, { base64: 'Q' }, 'gpt-6-luna'), /tegoed/);
    zetFetch(async () => { throw new TypeError('Failed to fetch'); });
    await assert.rejects(leesHoes({ openai: 'k' }, { base64: 'Q' }, 'gpt-6-luna'), /Geen verbinding met OpenAI/);
  } finally {
    zetKostenTeller(null);
    zetFetch(null);
  }
});

test('Claude: kosten gemeld met het model dat het antwoord gaf', async () => {
  const gemeld = [];
  zetKostenTeller((k) => gemeld.push(k));
  class NepAnthropic {
    constructor() {
      this.beta = { messages: { create: async () => ({ model: 'claude-sonnet-5-5', usage: { input_tokens: 4000, output_tokens: 6000 }, stop_reason: 'end_turn', content: [{ type: 'text', text: '{"ruggen":[]}' }] }) } };
    }
  }
  zetSdkLader(async () => ({ default: NepAnthropic }));
  try {
    await leesRuggen('sleutel', { base64: 'QUJD', breedte: 800, hoogte: 600 }, 'beste');
    assert.equal(gemeld[0].model, 'claude-sonnet-5-5');
    assert.ok(Math.abs(gemeld[0].dollar - (4000 * 2 + 6000 * 10) / 1e6) < 1e-9);
  } finally {
    zetKostenTeller(null);
  }
});

test('Herkenning: elke keuze toont de kosten per vak, uit dezelfde prijstabel', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const modellen = { ...Object.fromEntries(Object.entries(NIVEAUS).map(([n, v]) => [n, v.model])), ...Object.fromEntries(Object.keys(OPENAI_MODELLEN).map((m) => [m, m])) };
  assert.ok(VAK_TOKENS.invoer > 0 && VAK_TOKENS.uitvoer > 0);
  for (const [niveau, model] of Object.entries(modellen)) {
    const regel = html.split('\n').find((r) => r.includes(`name="niveau" value="${niveau}"`));
    assert.ok(regel, niveau);
    const bedrag = kostenPerVak(model);
    assert.ok(regel.includes(`ca. ${bedrag} per vak`), `${niveau}: ${regel}`);
    assert.ok(!/miljoen/.test(regel), niveau);
  }
  assert.equal(kostenPerVak('onbekend-model'), null);
});

test('Een lege plaat invoegen tussen twee platen schuift de rest op', () => {
  const rij = [0, 1, 2].map((n) => ({ id: `p${n}`, vakId: 'v', positie: n, status: 'herkend' }));
  const ander = { id: 'x', vakId: 'w', positie: 0, status: 'herkend' };
  const platen = [...rij, ander];
  const { nieuw, veranderd } = voegLegeIn(platen, 'v', 'p0', 'na', 'nieuw1', 123);
  assert.equal(nieuw.status, 'onbekend');
  assert.equal(nieuw.vakId, 'v');
  assert.equal(nieuw.toegevoegd, 123);
  platen.push(nieuw);
  assert.deepEqual(platenInVak(platen, 'v').map((p) => p.id), ['p0', 'nieuw1', 'p1', 'p2']);
  assert.ok(veranderd.includes(nieuw));
  assert.equal(ander.positie, 0);
  const { nieuw: eerst } = voegLegeIn(platen, 'v', 'p0', 'voor', 'nieuw2');
  platen.push(eerst);
  assert.deepEqual(platenInVak(platen, 'v').map((p) => p.id), ['nieuw2', 'p0', 'nieuw1', 'p1', 'p2']);
  assert.deepEqual(platenInVak(platen, 'v').map((p) => p.positie), [0, 1, 2, 3, 4]);
});

test('Een ingevoegde plaat krijgt een plek op de foto, ten koste van de buren', () => {
  const rug = (n, l, r) => ({ id: `p${n}`, vakId: 'v', positie: n, fotoId: 'f1', status: 'herkend', rugBox: { x_links: l, x_rechts: r, helling_links: -0.1, helling_rechts: -0.2 } });
  const platen = [rug(0, 0, 100), rug(1, 100, 200), rug(2, 200, 300)];
  const { nieuw } = voegLegeIn(platen, 'v', 'p0', 'na', 'n');
  assert.equal(nieuw.fotoId, 'f1');
  // De buren staan er nog, iets smaller; de nieuwe past er tussen zonder overlap.
  assert.equal(platen[0].rugBox.x_rechts, 80);
  assert.equal(platen[1].rugBox.x_links, 120);
  assert.equal(nieuw.rugBox.x_links, 80);
  assert.equal(nieuw.rugBox.x_rechts, 120);
  assert.equal(nieuw.rugBox.helling_links, -0.2);
  assert.equal(nieuw.rugBox.helling_rechts, -0.1);
  assert.equal(platen[2].rugBox.x_links, 200);
  // Achteraan: alleen de linkerbuur geeft ruimte.
  const { nieuw: laatste } = voegLegeIn([...platen, nieuw], 'v', 'p2', 'na', 'm');
  assert.equal(platen[2].rugBox.x_rechts, 275);
  assert.deepEqual([laatste.rugBox.x_links, laatste.rugBox.x_rechts], [275, 300]);
  // Vooraan: alleen de rechterbuur.
  const { nieuw: eerste } = voegLegeIn([...platen, nieuw, laatste], 'v', 'p0', 'voor', 'k');
  assert.equal(platen[0].rugBox.x_links, 20);
  assert.deepEqual([eerste.rugBox.x_links, eerste.rugBox.x_rechts], [0, 20]);
});

test('Een ingevoegde plaat naast platen zonder plek op de foto krijgt ook geen plek', () => {
  const platen = [{ id: 'a', vakId: 'v', positie: 0, status: 'herkend' }];
  const { nieuw } = voegLegeIn(platen, 'v', 'a', 'na', 'n');
  assert.equal(nieuw.rugBox, undefined);
  assert.equal(nieuw.fotoId, undefined);
});

test('Verwerken extra foto: bij "niet verhuizen" blijven platen uit een ander vak staan en komt er een nieuwe bij', async () => {
  const platen = [bekend('z', 'Can', 'Tago Mago', { vakId: '3-3', positie: 4 })];
  const ruggen = [{ x_links: 0, x_rechts: 10, ...gelezen('Can', 'Tago Mago') }];
  let gevraagd = null;
  const r = await verwerkRuggen({
    foto: { id: 'f' }, ruggen, vakId: '0-0', platen, discogs: null, nieuwId: () => 'n',
    bijVerhuizen: async (info) => { gevraagd = info; return false; },
  });
  assert.deepEqual(gevraagd, { aantal: 1, vanVakken: ['3-3'] });
  assert.equal(r.verhuisd.length, 0);
  assert.equal(r.nieuwe.length, 1);
  assert.equal(platen[0].vakId, '3-3');
  assert.equal(platen[0].verhuisdVan, undefined);
});

test('Verwerken extra foto: zonder platen uit een ander vak wordt er niets gevraagd', async () => {
  const platen = [bekend('z', 'Can', 'Tago Mago', { vakId: '0-0', positie: 4, nietGezien: true })];
  const ruggen = [{ x_links: 0, x_rechts: 10, ...gelezen('Can', 'Tago Mago') }];
  let gevraagd = false;
  const r = await verwerkRuggen({
    foto: { id: 'f' }, ruggen, vakId: '0-0', platen, discogs: null, nieuwId: () => 'n',
    bijVerhuizen: async () => { gevraagd = true; return false; },
  });
  assert.equal(gevraagd, false);
  assert.deepEqual(r.verhuisd.map((p) => p.id), ['z']);
});

test('Annuleren bij de vraag laat alles zoals het was', async () => {
  const platen = [bekend('z', 'Can', 'Tago Mago', { vakId: '3-3', positie: 4 })];
  const ruggen = [{ x_links: 0, x_rechts: 10, ...gelezen('Can', 'Tago Mago') }];
  const annuleer = async () => { throw Object.assign(new Error('Geannuleerd'), { geannuleerd: true }); };
  await assert.rejects(verwerkRuggen({ foto: { id: 'f' }, ruggen, vakId: '0-0', platen, discogs: null, nieuwId: () => 'n', bijVerhuizen: annuleer }), { geannuleerd: true });
  assert.equal(platen[0].vakId, '3-3');
  assert.equal(platen.length, 1);
});

test('Verwerken opnieuw: bij "niet verhuizen" blijft een plaat uit een ander vak staan', async () => {
  const { verwerkOpnieuw } = await import('../js/scan.js');
  const platen = [
    bekend('a', 'Caravan', 'Waterloo Lily', { positie: 0 }),
    bekend('z', 'Can', 'Tago Mago', { vakId: '3-3', positie: 4 }),
  ];
  const ruggen = [
    { x_links: 0, x_rechts: 10, ...gelezen('Can', 'Tago Mago') },
    { x_links: 10, x_rechts: 20, ...gelezen('Caravan', 'Waterloo Lily') },
  ];
  let n = 0;
  const r = await verwerkOpnieuw({ foto: { id: 'f2' }, ruggen, vakId: '0-0', platen, discogs: null, nieuwId: () => `n${n++}`, bijVerhuizen: async () => false });
  assert.equal(r.verhuisd.length, 0);
  assert.equal(r.nieuwe.length, 1);
  assert.equal(platen[1].vakId, '3-3');
  assert.equal(r.nietGezien.length, 0);
});

// ---------- Alleen de foto vernieuwen ----------
// Een vak van 80 platen; 20 daarvan zijn met de hand ingevuld en worden steeds
// verkeerd of niet gelezen, 3 zijn verplaatst en hebben geen plek op de oude foto.
function woord(n) {
  let x = (n * 7919 + 13) % 456976;
  let uit = '';
  for (let k = 0; k < 4; k++) { uit += 'bcdfghjklmnprstvwz'[x % 18] + 'aeiou'[(x >> 3) % 5]; x = (x * 31 + 17) % 456976; }
  return uit;
}
const HANDMATIG = (k) => k % 4 === 1;
function grootVak() {
  return Array.from({ length: 80 }, (_, k) => {
    const p = {
      id: `g${k}`, vakId: 'v', positie: k, artiest: woord(k), titel: `${woord(k + 200)} ${woord(k + 400)}`, status: 'herkend',
      discogsId: 5000 + k, discogsInstanceId: 9000 + k, rating: k % 6, notitie: `n${k}`,
      rugTekst: HANDMATIG(k) ? 'onleesbaar stuk' : woord(k), fotoId: 'oud', rugBox: { x_links: 20 * k, x_rechts: 20 * k + 20 },
    };
    if ([12, 40, 41].includes(k)) { delete p.fotoId; delete p.rugBox; }
    return p;
  });
}
function grootFoto(platen, { mist = [], extraNa = [] } = {}) {
  const uit = [];
  platen.forEach((p, k) => {
    if (mist.includes(k)) return;
    const leeg = HANDMATIG(k) && k % 8 === 1;
    const fout = HANDMATIG(k) && !leeg;
    uit.push({
      van: k, tekst: leeg ? '' : fout ? woord(k + 900) : `${p.artiest} ${p.titel}`, artiest: leeg ? '' : fout ? woord(k + 900) : p.artiest,
      titel: leeg ? '' : fout ? woord(k + 1200) : p.titel, catalogusnummer: '', leesbaarheid: leeg ? 'onleesbaar' : 'goed',
    });
    if (extraNa.includes(k)) uit.push({ van: null, tekst: '', artiest: '', titel: '', catalogusnummer: '', leesbaarheid: 'onleesbaar' });
  });
  return uit.map((r, i) => ({ ...r, x_links: 30 + 18 * i, x_rechts: 48 + 18 * i, helling_links: 0, helling_rechts: 0 }));
}
const zonderPlek = ({ fotoId, rugBox, rugBeeld, plekOnzeker, ...rest }) => rest;

test('Foto vernieuwen: 20 handmatige platen blijven, alles krijgt zijn eigen rug en geen gaten', () => {
  const platen = grootVak();
  const voor = structuredClone(platen);
  const ruggen = grootFoto(platen);
  const v = stelVoor(platen, ruggen);
  assert.deepEqual(platen, voor, 'een voorstel verandert niets');
  assert.ok(v.regels.every((r, k) => ruggen[r.rug]?.van === k && !r.onzeker));
  const foto = { id: 'nieuw' };
  assert.equal(neemPlekken(v.regels, foto, ruggen).length, 80);
  assert.deepEqual(platen.map(zonderPlek), voor.map(zonderPlek));
  assert.ok(platen.every((p) => p.fotoId === 'nieuw' && p.rugBox));
  assert.deepEqual(foto.ruggen.map((r) => r.plaatId), platen.map((p) => p.id));
});

test('Foto vernieuwen: een gemiste en een extra rug schuiven de rest niet op', () => {
  const platen = grootVak();
  const ruggen = grootFoto(platen, { mist: [25], extraNa: [57] });
  const v = stelVoor(platen, ruggen);
  assert.equal(v.regels.length, 80);
  const fout = v.regels.filter((r, k) => r.rug >= 0 && ruggen[r.rug].van !== k);
  assert.ok(fout.every((r) => r.onzeker), 'wat niet klopt is gemarkeerd');
  assert.ok(v.regels.filter((r) => r.onzeker).length <= 4);
  assert.ok(v.regels.every((r) => r.box && r.box.x_rechts > r.box.x_links));
  for (let k = 1; k < 80; k++) assert.ok(v.regels[k].box.x_links >= v.regels[k - 1].box.x_rechts - 1e-6);
});

test('Foto vernieuwen: het rugbeeld wijst aan welke onleesbare rug de extra is', () => {
  const leeg = { tekst: '', artiest: '', titel: '', leesbaarheid: 'onleesbaar' };
  const platen = [{ artiest: 'A', titel: 'Een' }, { artiest: 'B', titel: 'Twee' }];
  const beeld = (i, j) => (i === j - 1 ? 0.9 : 0.1);
  assert.deepEqual(legLangs(platen, [leeg, leeg, leeg], beeld).plek, [1, 2]);
  const uit = legLangs([{ artiest: 'Kraftwerk', titel: 'Autobahn' }, ...platen, { artiest: 'Can', titel: 'Tago Mago' }],
    [{ artiest: 'Kraftwerk', titel: 'Autobahn', leesbaarheid: 'goed' }, leeg, leeg, leeg, { artiest: 'Can', titel: 'Tago Mago', leesbaarheid: 'goed' }],
    (i, j) => (i === 1 && j === 1) || (i === 2 && j === 3) ? 0.9 : 0.1);
  assert.deepEqual(uit.plek, [0, 1, 3, 4]);
  assert.equal(uit.onzeker.size, 0);
});

test('Foto vernieuwen: een duidelijke naam wint van een tegensprekend rugbeeld', () => {
  const a = { artiest: 'Kraftwerk', titel: 'Autobahn', leesbaarheid: 'goed' };
  const b = { artiest: 'Can', titel: 'Tago Mago', leesbaarheid: 'goed' };
  assert.deepEqual(legLangs([a, b], [a, b], (i, j) => (i === j ? -0.5 : 1)).plek, [0, 1]);
});

test('Foto vernieuwen: platen buiten beeld houden hun oude plek, uit de kast telt niet als rug', () => {
  const platen = grootVak();
  const v = stelVoor(platen, grootFoto(platen).slice(0, 40));
  assert.ok(v.regels.slice(0, 40).every((r) => r.box));
  assert.ok(v.regels.slice(40).every((r) => !r.box && !r.onzeker));
  platen[20].eruit = 1;
  const ruggen = grootFoto(platen, { mist: [20] });
  const w = stelVoor(platen, ruggen);
  assert.equal(w.regels[20].rug, -1);
  assert.ok(w.regels.every((r, k) => k === 20 || ruggen[r.rug].van === k));
  assert.ok(w.regels.every((r) => !r.onzeker));
});

test('Rugbeeld: dezelfde rug bij ander licht lijkt, een andere rug niet, een egale geeft niets', () => {
  const [w, h] = [90, 300];
  const maak = (licht, schuif) => {
    const uit = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const n = Math.floor(x / 30);
        const k = Math.floor((y + schuif) / 9);
        uit[y * w + x] = n === 2 ? 50 : (((k * (n ? 37 : 53) + n * 11) * 7919) % 97) * licht + 20;
      }
    }
    return uit;
  };
  const bereik = { boven: 10, onder: 290, midden: 150 };
  const rug = (n) => ({ x_links: 30 * n, x_rechts: 30 * n + 30, helling_links: 0, helling_rechts: 0 });
  const af = (b, n) => vingerafdruk(b, w, h, rug(n), bereik);
  const a = maak(1, 0);
  const b = maak(0.6, 5);
  assert.equal(af(a, 0).length, 64);
  assert.ok(lijktBeeld(af(a, 0), af(b, 0)) > 0.65);
  assert.ok(lijktBeeld(af(a, 0), af(b, 1)) < 0.5);
  assert.equal(af(a, 2), null);
  assert.equal(lijktBeeld(null, af(a, 0)), null);
});

test('Rugbeeld: alleen een plaat op een rug uit de foto zelf heeft een eigen beeld', () => {
  const foto = { bereik: {}, ruggen: [{ plaatId: 'a', x_links: 0, x_rechts: 20 }] };
  assert.ok(eigenRug({ id: 'a', rugBox: { x_links: 0, x_rechts: 20 } }, foto));
  assert.ok(!eigenRug({ id: 'a', rugBox: { x_links: 0, x_rechts: 16 } }, foto));
  assert.ok(!eigenRug({ id: 'b', rugBox: { x_links: 0, x_rechts: 20 } }, foto));
});

// Een profiel met randen op de gegeven plekken; sterkte per rand.
function nepGrenzen(randen, tot) {
  const uit = [];
  for (let x = 0; x <= tot; x += 3) uit.push({ x, helling: 0, sterkte: 0 });
  for (const [x, sterkte] of randen) uit.push({ x, helling: 0.01, sterkte });
  return uit;
}

test('Op maat: het bekende aantal vult de foto zonder gaten, op de zichtbare randen', () => {
  // Zes ruggen; de rand op 160 is zwak en op 78 staat een valse rand vlak naast een echte.
  const echt = [40, 70, 110, 140, 160, 200, 230];
  const grenzen = nepGrenzen([...echt.map((x) => [x, x === 160 ? 0.3 : 0.9]), [78, 0.5]], 300);
  const v = verdeelOpMaat({ aantal: 6, grenzen, van: 40, tot: 230 });
  assert.deepEqual([v[0].x_links, ...v.map((r) => r.x_rechts)], echt);
  assert.ok(v.every((r) => !r.dubbel));
  // Eén plaat te weinig in de lijst: nog steeds geen gat, wel een aanwijzing.
  const w = verdeelOpMaat({ aantal: 5, grenzen: nepGrenzen(echt.map((x) => [x, 0.9]), 300), van: 40, tot: 230 });
  assert.ok(w.every((r, i) => !i || r.x_links === w[i - 1].x_rechts));
  assert.equal(w.filter((r) => r.dubbel).length, 1);
  assert.equal(verdeelOpMaat({ aantal: 500, grenzen, van: 40, tot: 230 }), null);
});

test('Op maat: gat en geperste rug in hetzelfde stuk lossen op, verzetten en vastleggen werken', () => {
  const lees = (artiest, titel, a, b) => ({ artiest, titel, tekst: `${artiest} ${titel}`, leesbaarheid: titel ? 'goed' : 'onleesbaar', x_links: a, x_rechts: b });
  // De foto zag de tweede en derde rug als één; er zijn echt vijf ruggen van 20.
  const ruggen = [lees('Kraftwerk', 'Autobahn', 0, 20), lees('', '', 20, 60), lees('', '', 60, 80), lees('Can', 'Tago Mago', 80, 100)];
  const platen = [{ id: 'a', artiest: 'Kraftwerk', titel: 'Autobahn' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e', artiest: 'Can', titel: 'Tago Mago' }];
  const grenzen = nepGrenzen([[0, 0.9], [20, 0.9], [40, 0.2], [60, 0.9], [80, 0.9], [100, 0.9]], 100);
  const v = stelVoor(platen, ruggen);
  const ankers = ankersVan(v.regels);
  assert.deepEqual([...ankers.keys()], ['a', 'e']);
  const w = opMaat(v.regels, ruggen, grenzen, ankers);
  assert.deepEqual(w.map((r) => [r.box.x_links, r.box.x_rechts]), [[0, 20], [20, 40], [40, 60], [60, 80], [80, 100]]);
  assert.ok(w.every((r) => !r.onzeker));
  assert.equal(verzet(w, ankers, 'a', -1), null);
  const na = verzet(w, ankers, 'c', 1);
  assert.equal(na.get('c').x, 70);
  const x = opMaat(v.regels, ruggen, grenzen, na);
  assert.ok(x[2].box.x_links <= 70 && x[2].box.x_rechts >= 70);
  assert.equal(verzet(x, na, 'd', -1), null, 'niet voorbij een nagekeken plaat');
  const foto = { id: 'f' };
  neemPlekken(x, foto, ruggen, na);
  assert.deepEqual(foto.ruggen.map((r) => r.plaatId), ['a', 'b', 'c', 'd', 'e']);
  assert.ok(platen[2].plekVast && !platen[0].plekVast);
  assert.ok(eigenRug(platen[1], { ...foto, bereik: {} }));
  assert.deepEqual(opMaat(v.regels, ruggen, [], ankers), v.regels, 'zonder randen blijft het oude voorstel');
});

test('Foto bewaren: als bytes, en een onleesbaar bestand wordt herkend', async () => {
  const { naarRecord, vanRecord } = await import('../js/opslag.js');
  const foto = { id: 'f', breedte: 3, blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }) };
  const record = await naarRecord(foto);
  assert.ok(record.bytes instanceof ArrayBuffer && !('blob' in record));
  const terug = await vanRecord(record);
  assert.equal(terug.blob.type, 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await terug.blob.arrayBuffer())], [1, 2, 3]);
  // Een foto van vroeger: nog als Blob bewaard.
  assert.ok(!(await vanRecord({ id: 'g', blob: foto.blob })).stuk);
  const kapot = { type: 'image/jpeg', arrayBuffer: async () => { throw new Error('weg'); } };
  assert.equal((await vanRecord({ id: 'h', blob: kapot, ruggen: [1] })).stuk, true);
  assert.equal(await vanRecord(undefined), null);
});

test('Nakijken: een pijl verplaatst de plaat precies één rug en rekt hem niet op', () => {
  const ruggen = Array.from({ length: 6 }, (_, i) => ({ artiest: '', titel: '', tekst: '', leesbaarheid: 'onleesbaar', x_links: 20 * i, x_rechts: 20 * i + 20 }));
  const platen = ruggen.map((_, i) => ({ id: `p${i}` }));
  const grenzen = nepGrenzen(Array.from({ length: 7 }, (_, i) => [20 * i, 0.9]), 120);
  const v = stelVoor(platen, ruggen);
  const w = opMaat(v.regels, ruggen, grenzen, new Map());
  for (const [stap, doel] of [[1, [60, 80]], [-1, [20, 40]]]) {
    const ankers = verzet(w, new Map(), 'p2', stap);
    const x = opMaat(v.regels, ruggen, grenzen, ankers);
    assert.deepEqual([x[2].box.x_links, x[2].box.x_rechts], doel);
    assert.ok(x.every((r, i) => !i || r.box.x_links === x[i - 1].box.x_rechts));
  }
  // Ligt de plaat over twee ruggen, dan kiest de pijl eerst een van die twee.
  const vijf = stelVoor(platen.slice(0, 5), ruggen);
  const y = opMaat(vijf.regels, ruggen, grenzen, new Map());
  const k = y.findIndex((r) => r.box.x_rechts - r.box.x_links === 40);
  assert.ok(k >= 0);
  const na = opMaat(vijf.regels, ruggen, grenzen, verzet(y, new Map(), `p${k}`, 1));
  assert.deepEqual([na[k].box.x_links, na[k].box.x_rechts], [y[k].box.x_links + 20, y[k].box.x_rechts]);
});

test('Opnieuw verdelen vergeet eerder bevestigde plekken, nakijken niet', () => {
  const box = { x_links: 20, x_rechts: 40 };
  const regels = [{ plaat: { id: 'a', plekVast: true, rugBox: box }, box: { x_links: 0, x_rechts: 20 }, anker: 3 }];
  assert.equal(ankersVan(regels).get('a').x, 30);
  assert.deepEqual(ankersVan(regels, true).get('a'), { x: 10, gewicht: 3 });
});

test('Artwork: alle afbeeldingen van een release, de hoofdafbeelding eerst', async () => {
  const { artworkVan } = await import('../js/discogs.js');
  const release = {
    images: [
      { type: 'secondary', uri: 'https://i/achter.jpg', uri150: 'https://i/achter-150.jpg', width: 600, height: 600 },
      { type: 'primary', uri: 'https://i/voor.jpg', uri150: '', width: 600, height: 590 },
      { type: 'secondary', uri: '' },
    ],
  };
  assert.deepEqual(artworkVan(release), [
    { groot: 'https://i/voor.jpg', klein: 'https://i/voor.jpg', breed: 600, hoog: 590, hoofd: true },
    { groot: 'https://i/achter.jpg', klein: 'https://i/achter-150.jpg', breed: 600, hoog: 600, hoofd: false },
  ]);
  assert.deepEqual(artworkVan({}), []);
  assert.deepEqual(artworkVan(null), []);
});

test('Terug van Spotify: de albumlink één keer vragen, daarna sterren; niet op Spotify vraagt nooit', async () => {
  const { naTerugkomst } = await import('../js/spotify.js');
  const nu = 10_000_000;
  const zocht = nu - 120_000;
  const luisterde = nu - 120_000;
  assert.equal(naTerugkomst({}, { zocht, luisterde, nu }), 'album');
  assert.equal(naTerugkomst({ spotifyGevraagd: nu - 86400000 }, { zocht, luisterde, nu }), 'sterren');
  assert.equal(naTerugkomst({ spotify: { album: null, zelf: true } }, { zocht, luisterde, nu }), 'sterren');
  assert.equal(naTerugkomst({ spotify: { album: 'x' } }, { luisterde, nu }), 'sterren');
  assert.equal(naTerugkomst({ spotify: { album: 'x' } }, { luisterde: nu - 10_000, nu }), null);
  assert.equal(naTerugkomst({}, { zocht: nu - 3_600_000, luisterde: nu - 3_600_000, nu }), 'sterren');
  assert.equal(naTerugkomst({}, { nu }), null);
});

test('Inzoomen: rond je vingers, niet voorbij de randen, en dubbeltik heen en terug', async () => {
  const { knijp, zoomOm, schuif, dubbeltik, begrens, MAX_ZOOM } = await import('../js/zoom.js');
  const maat = { breed: 400, hoog: 300 };
  const z = zoomOm({ s: 1, x: 0, y: 0 }, 2, [100, 50], maat);
  assert.deepEqual(z, { s: 2, x: -100, y: -50 });
  // Het punt onder de vinger blijft op zijn plek: (100 - x) / s == 100.
  assert.equal((100 - z.x) / z.s, 100);
  // Knijpen en tegelijk schuiven: het punt volgt je vingers.
  const k = knijp({ s: 1, x: 0, y: 0 }, [200, 150], [180, 140], 2, maat);
  assert.deepEqual(k, { s: 2, x: -220, y: -160 });
  // Niet voorbij de randen en niet verder dan het maximum.
  assert.deepEqual(schuif(z, 500, 500, maat), { s: 2, x: 0, y: 0 });
  assert.deepEqual(schuif(z, -900, -900, maat), { s: 2, x: -400, y: -300 });
  assert.equal(zoomOm(z, 10, [0, 0], maat).s, MAX_ZOOM);
  // Uitzoomen tot onder 1 geeft het hele beeld.
  assert.deepEqual(zoomOm(z, 0.3, [10, 10], maat), { s: 1, x: 0, y: 0 });
  assert.deepEqual(begrens({ s: 1, x: -20, y: 5 }, maat), { s: 1, x: 0, y: 0 });
  assert.deepEqual(dubbeltik({ s: 1, x: 0, y: 0 }, [0, 0], maat), { s: 2.5, x: 0, y: 0 });
  assert.deepEqual(dubbeltik(z, [0, 0], maat), { s: 1, x: 0, y: 0 });
});

test('Openen: zonder AI-sleutel op de collectie, en alleen zonder platen naar instellingen', async () => {
  const { startScherm, naHetLaden } = await import('../js/omgeving.js');
  assert.equal(startScherm({ sleutel: true, artifact: false }), 'kast');
  assert.equal(startScherm({ sleutel: false, artifact: true }), 'kast');
  assert.equal(startScherm({ sleutel: false, artifact: false }), 'collectie');
  assert.equal(naHetLaden({ sleutel: false, artifact: false, aantal: 0, scherm: 'collectie' }), 'instellingen');
  assert.equal(naHetLaden({ sleutel: false, artifact: false, aantal: 120, scherm: 'collectie' }), null);
  assert.equal(naHetLaden({ sleutel: false, artifact: false, aantal: 0, scherm: 'ontdek' }), null);
  assert.equal(naHetLaden({ sleutel: true, artifact: false, aantal: 0, scherm: 'kast' }), null);
});

test("Cd's: een vak is LP of CD, en dat stuurt herkenning en zoeken", async () => {
  const kast = await import('../js/kast.js');
  const { ruggenPrompt, strokenPrompt, hoesPrompt, HOES_PROMPT } = await import('../js/herkenning.js');
  let k = kast.nieuwVak({ vakken: [] }, 'v1', 'Woonkamer');
  k = kast.nieuwVak(k, 'v2', 'Cd-rek', 'cd');
  assert.equal(kast.soortVan(k, 'v1'), 'lp');
  assert.equal(kast.soortVan(k, 'v2'), 'cd');
  assert.equal(kast.soortVan(k, 'onbekend'), 'lp');
  // Bewaard en weer geladen blijft de soort; een oud vak is LP.
  const terug = kast.kastVan(JSON.parse(JSON.stringify(k)));
  assert.equal(kast.soortVan(terug, 'v2'), 'cd');
  assert.equal(terug.vakken[0].soort, undefined);
  assert.equal(kast.soortVan(kast.zetSoort(terug, 'v2', 'lp'), 'v2'), 'lp');
  assert.equal(kast.soortVan(kast.zetSoort(terug, 'v1', 'cd'), 'v1'), 'cd');
  // Het formaat van een plaat: wat Discogs zegt, anders de soort van zijn vak.
  assert.equal(kast.formaatVan({ vakId: 'v2' }, k), 'cd');
  assert.equal(kast.formaatVan({ vakId: 'v2', formaat: 'lp' }, k), 'lp');
  assert.equal(kast.formaatVan({ vakId: 'v1' }, k), 'lp');
  assert.equal(kast.gemengd([{ vakId: 'v1' }, { vakId: 'v1' }], k), false);
  assert.equal(kast.gemengd([{ vakId: 'v1' }, { vakId: 'v2' }], k), true);

  assert.match(ruggenPrompt(100, 50, 'cd'), /CD/);
  assert.doesNotMatch(ruggenPrompt(100, 50, 'cd'), /vinyl/i);
  assert.match(ruggenPrompt(100, 50), /vinyl LP/);
  assert.match(strokenPrompt(5, 'cd'), /CD/);
  assert.doesNotMatch(strokenPrompt(5, 'cd'), /vinyl/i);
  assert.match(hoesPrompt('cd'), /CD/);
  assert.equal(hoesPrompt('lp'), HOES_PROMPT);

  assert.ok(zoekParams({ artiest: 'Bjork', titel: 'Post', formaat: 'cd' }).every((p) => p.format === 'CD'));
  assert.ok(zoekParams({ artiest: 'Bjork', titel: 'Post' }).every((p) => p.format === 'Vinyl'));
  assert.equal(naarPlaat({ id: 1, title: 'Bjork - Post', format: ['CD', 'Album'] }).formaat, 'cd');
  assert.equal(naarPlaat({ id: 1, title: 'Bjork - Post', format: ['Vinyl', 'LP', 'Album'] }).formaat, 'lp');
  assert.equal('formaat' in naarPlaat({ id: 1, title: 'Bjork - Post' }), false);
});

test('Gedraaide foto: liggende ruggen worden herkend, staande niet', async () => {
  const { ligVerhouding, LIGT_GEDRAAID } = await import('../js/ruggen.js');
  const { draaiPrompt } = await import('../js/herkenning.js');
  const w = 120;
  const h = 80;
  // Staande ruggen: elke 6 pixels een andere grijswaarde in de breedte.
  const staand = new Float32Array(w * h).map((_, i) => ((Math.floor((i % w) / 6) * 53) % 200));
  // Dezelfde ruggen een kwartslag gedraaid: de strepen lopen liggend.
  const liggend = new Float32Array(w * h).map((_, i) => ((Math.floor(Math.floor(i / w) / 6) * 53) % 200));
  assert.ok(ligVerhouding(staand, w, h) < LIGT_GEDRAAID);
  assert.ok(ligVerhouding(liggend, w, h) > LIGT_GEDRAAID);
  assert.match(draaiPrompt('cd'), /CD/);
  assert.match(draaiPrompt('lp'), /vinyl/);
});
