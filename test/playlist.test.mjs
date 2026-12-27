import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kiesNummer, platenVanDeWeek, voorkeurUitAntwoord, eigenNummers, beschrijving } from '../js/playlist.js';
import { nieuweTelling, telBestand, maakProfiel, smaakVan } from '../js/ontdek.js';

const album = [
  { id: 'a', naam: 'Intro', ms: 40000 },
  { id: 'b', naam: 'Zombie', ms: 740000 },
  { id: 'c', naam: 'Mr. Follow Follow', ms: 900000 },
  { id: 'd', naam: 'Observation Is No Crime - Remastered', ms: 500000 },
];

test('Nummer kiezen: eerst wat je zelf draaide, dan het model, dan het album; verversen geeft een ander', () => {
  assert.equal(kiesNummer(album, { eigen: [['c', 'Mr. Follow Follow', 30]], voorkeur: ['Zombie'] }).id, 'c');
  assert.equal(kiesNummer(album, { voorkeur: ['Zombie'] }).waarom, 'model');
  assert.equal(kiesNummer(album, { voorkeur: ['Observation Is No Crime'] }).id, 'd');
  assert.equal(kiesNummer(album, {}).id, 'b');
  const gehad = [];
  for (let i = 0; i < 4; i++) {
    const k = kiesNummer(album, { voorkeur: ['Zombie'], gehad });
    assert.ok(!gehad.includes(k.id) && !k.opnieuw);
    gehad.push(k.id);
  }
  assert.deepEqual(gehad, ['b', 'c', 'd', 'a']);
  const rond = kiesNummer(album, { voorkeur: ['Zombie'], gehad });
  assert.equal(rond.opnieuw, true);
  assert.equal(rond.id, 'b');
  assert.equal(kiesNummer([], {}), null);
});

test('Platen van de week op volgorde van de stapels, elke plaat één keer', () => {
  const lijst = platenVanDeWeek({ themas: { verras: [{ id: '1' }, { id: '9' }], freak: [{ id: '1' }, { id: '2' }], raak: [{ id: '3' }] } });
  assert.deepEqual(lijst.map((x) => x.id), ['1', '9', '3', '2']);
  assert.equal(new Set(lijst.map((x) => x.id)).size, 4);
  assert.match(beschrijving('2026-W52', 4), /week 52: 4 platen/);
});

test('Antwoord van het model: alleen bestaande nummers; eigen nummers uit de geschiedenis', () => {
  const uit = voorkeurUitAntwoord({ albums: [{ id: 'p1', nummers: ['Verzonnen', 'zombie', 'Intro'] }, { id: 'x', nummers: ['Zombie'] }] }, [{ id: 'p1', nummers: album }]);
  assert.deepEqual(uit, { p1: ['zombie', 'Intro'] });
  const t = nieuweTelling();
  const rij = (nummer, uri, min) => ({ master_metadata_album_artist_name: 'Fela Kuti', master_metadata_album_album_name: 'Zombie', master_metadata_track_name: nummer, spotify_track_uri: `spotify:track:${uri}`, ms_played: min * 60000, ts: '2026-01-01T10:00:00Z' });
  telBestand(t, 'Streaming_History_Audio_2026.json', [rij('Zombie', 'b', 20), rij('Mr. Follow Follow', 'c', 35), rij('Zombie', 'b', 10)]);
  const s = smaakVan(maakProfiel(t));
  assert.deepEqual(eigenNummers(s, { artiest: 'Fela Kuti', titel: 'Zombie' }), [['c', 'Mr. Follow Follow', 35], ['b', 'Zombie', 30]]);
});

test('Spotify: playlist maken en vullen, met het oude adres als terugval', async () => {
  const { Spotify, SCOPE_PLAYLIST, inlogUrl } = await import('../js/spotify.js');
  assert.ok(decodeURIComponent(inlogUrl({ redirect: 'x', challenge: 'c', state: 's' })).includes(SCOPE_PLAYLIST));
  let token = { toegang: 't', ververs: 'v', verloopt: Date.now() + 3600000, scope: 'user-read-private' };
  const opslag = { haal: () => token, bewaar: (t) => { token = t; } };
  const verzoeken = [];
  const antwoord = (status, json) => ({ ok: status < 300, status, json: async () => json, headers: { get: () => null } });
  const sp = new Spotify(opslag, async (url, init = {}) => {
    verzoeken.push([init.method ?? 'GET', url.replace('https://api.spotify.com/v1', ''), init.body ? JSON.parse(init.body) : null]);
    if (url.endsWith('/me/playlists')) return antwoord(201, { id: 'pl1' });
    if (url.endsWith('/items')) return antwoord(404, { error: { message: 'Not found' } });
    if (url.endsWith('/playlists/weg')) return antwoord(404, {});
    return antwoord(200, { snapshot_id: 'x' });
  });
  assert.equal(sp.magPlaylist, false);
  token = { ...token, scope: `user-read-private ${SCOPE_PLAYLIST}` };
  assert.equal(sp.magPlaylist, true);
  assert.equal(await sp.maakPlaylist('Uit de Groef', 'tekst'), 'pl1');
  await sp.zetPlaylist('pl1', { naam: 'Uit de Groef', tekst: 't', nummers: ['a', 'b'] });
  assert.deepEqual(verzoeken.map(([m, u]) => `${m} ${u}`), ['POST /me/playlists', 'PUT /playlists/pl1', 'PUT /playlists/pl1/items', 'PUT /playlists/pl1/tracks']);
  assert.deepEqual(verzoeken[0][2], { name: 'Uit de Groef', description: 'tekst', public: false });
  assert.deepEqual(verzoeken[3][2], { uris: ['spotify:track:a', 'spotify:track:b'] });
  await assert.rejects(sp.zetPlaylist('weg', { naam: 'x', tekst: '', nummers: [] }), (f) => f.weg === true);
});
