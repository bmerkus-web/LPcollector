import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { leesZip } from '../js/zip.js';
import { isLuisterBestand, nieuweTelling, telBestand, maakProfiel, smaakVan, artiestIn, beoordeel, vulKrat, telThemas, kanOntdekken, terugkoppeling, stijlenUitCollectie, stijlenUitAntwoord, smaakVraag } from '../js/ontdek.js';

// Een kleine zip in elkaar zetten: één bestand ingepakt, één gewoon.
function maakZip(bestanden) {
  const delen = [];
  const map = [];
  let o = 0;
  for (const [naam, tekst, inpakken] of bestanden) {
    const ruw = Buffer.from(tekst);
    const data = inpakken ? deflateRawSync(ruw) : ruw;
    const n = Buffer.from(naam);
    const kop = Buffer.alloc(30);
    kop.writeUInt32LE(0x04034b50, 0);
    kop.writeUInt16LE(inpakken ? 8 : 0, 8);
    kop.writeUInt32LE(data.length, 18);
    kop.writeUInt32LE(ruw.length, 22);
    kop.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(inpakken ? 8 : 0, 10);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(ruw.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(o, 42);
    map.push(c, n);
    delen.push(kop, n, data);
    o += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(map);
  const eind = Buffer.alloc(22);
  eind.writeUInt32LE(0x06054b50, 0);
  eind.writeUInt16LE(bestanden.length, 8);
  eind.writeUInt16LE(bestanden.length, 10);
  eind.writeUInt32LE(cd.length, 12);
  eind.writeUInt32LE(o, 16);
  return new Blob([...delen, cd, eind]);
}

const NU = Date.parse('2026-12-01T00:00:00Z');
const rij = (artiest, album, minuten, ts = '2026-06-01T10:00:00Z') => ({ master_metadata_album_artist_name: artiest, master_metadata_album_album_name: album, ms_played: minuten * 60000, ts });

test('Zip: alleen de gevraagde bestanden, ingepakt en gewoon', async () => {
  const zip = maakZip([
    ['Spotify Extended Streaming History/Streaming_History_Audio_2020.json', JSON.stringify([rij('Fela Kuti', 'Zombie', 30)]), true],
    ['Spotify Account Data/Payments.json', '{}', false],
    ['Spotify Account Data/YourLibrary.json', JSON.stringify({ artists: [{ name: 'Khruangbin' }] }), false],
  ]);
  const lijst = await leesZip(zip, isLuisterBestand);
  assert.deepEqual(lijst.map((b) => b.naam.split('/')[1]), ['Streaming_History_Audio_2020.json', 'YourLibrary.json']);
  assert.equal(JSON.parse(await lijst[0].tekst())[0].master_metadata_album_artist_name, 'Fela Kuti');
  await assert.rejects(leesZip(new Blob(['geen zip'])), /Geen zip/);
});

test('Profiel: recent telt zwaarder, overslaan telt niet, korte geschiedenis alleen zonder de lange', () => {
  const t = nieuweTelling();
  telBestand(t, 'Streaming_History_Audio_2014.json', [rij('Oud', 'A', 600, '2014-06-01T10:00:00Z'), rij('Kort', 'B', 0.2)]);
  telBestand(t, 'Streaming_History_Audio_2026.json', [rij('Nieuw', 'C', 300), rij('Bob Marley & The Wailers', 'Exodus', 60)]);
  telBestand(t, 'StreamingHistory_music_0.json', [{ artistName: 'Dubbel', msPlayed: 3600000, endTime: '2026-05-01 10:00' }]);
  const p = maakProfiel(t, NU);
  const namen = p.artiesten.map((a) => a[0]);
  assert.deepEqual(namen.slice(0, 2), ['Nieuw', 'Oud']);
  assert.ok(!namen.includes('Kort') && !namen.includes('Dubbel'));
  assert.equal(p.uren, 16);
  const s = smaakVan(p);
  assert.equal(artiestIn(s, 'Bob Marley')?.naam, 'Bob Marley & The Wailers');
  assert.equal(artiestIn(s, 'bob marley and the wailers')?.uren, 1);
  const k = nieuweTelling();
  telBestand(k, 'StreamingHistory_music_0.json', [{ artistName: 'Alleen kort', msPlayed: 3600000, endTime: '2026-05-01 10:00' }]);
  assert.equal(maakProfiel(k, NU).artiesten[0][0], 'Alleen kort');
});

const plaat = (id, artiest, stijlen, extra = {}) => ({ id, artiest, titel: `T${id}`, stijlen, genres: [], status: 'herkend', vakId: 'v', ...extra });

test('Smaak: artiest en stijl geven de reden; sterren sturen bij', () => {
  const profiel = { artiesten: [['Tony Allen', 39, 13]], albums: [], stijlen: { Afrobeat: { w: 0.9, zoals: ['Tony Allen', 'Ebo Taylor'] }, Schlager: { w: -0.8, zoals: [] } } };
  const s = smaakVan(profiel);
  const eigen = beoordeel(plaat('a', 'Tony Allen', ['Afrobeat']), s);
  assert.match(eigen.reden, /39 uur Tony Allen/);
  assert.ok(eigen.past > 0.9);
  const stijl = beoordeel(plaat('b', 'Fela Kuti', ['Afrobeat']), s);
  assert.equal(stijl.reden, 'Afrobeat, zoals Tony Allen en Ebo Taylor');
  assert.ok(beoordeel(plaat('c', 'Heino', ['Schlager']), s).past < -0.5);
  const terug = terugkoppeling([plaat('d', 'X', ['Schlager'], { rating: 5 }), plaat('e', 'Y', ['Schlager'], { rating: 4 })]);
  assert.ok(beoordeel(plaat('c', 'Heino', ['Schlager']), s, terug).past > beoordeel(plaat('c', 'Heino', ['Schlager']), s).past);
});

test('Krat: thema, gewogen, één per artiest, en net gedraaid of weg komt niet', () => {
  const s = smaakVan({ artiesten: [], albums: [], stijlen: { Fusion: { w: 0.8, zoals: [] }, Schlager: { w: -0.9, zoals: [] } } });
  const platen = [
    plaat('1', 'A', ['Fusion']), plaat('2', 'A', ['Fusion']), plaat('3', 'B', ['Prog Rock']),
    plaat('4', 'C', ['Schlager'], { jaar: 1970 }), plaat('5', 'D', ['Fusion'], { eruit: NU }),
    plaat('6', 'E', ['Fusion'], { weg: NU - 86400000 }), plaat('7', 'F', ['Fusion'], { laatstGedraaid: NU - 5 * 86400000 }),
    plaat('8', 'G', ['Schlager'], { weg: NU }),
  ];
  let r = 0.3;
  const rnd = () => (r = (r * 9301 + 49297) % 233280 / 233280);
  const krat = vulKrat(platen, 'freak', s, { nu: NU, rnd });
  assert.equal(krat.length, 2);
  assert.ok(krat.some((k) => k.id === '3'));
  assert.ok(['1', '2'].includes(krat.find((k) => k.id !== '3').id));
  const tellen = telThemas(platen, s, { nu: NU });
  assert.equal(tellen.freak, 3);
  assert.equal(tellen.trash, 1);
  assert.equal(tellen.raak, 2);
  assert.equal(vulKrat(platen, 'trash', s, { nu: NU })[0].id, '4');
  assert.ok(!kanOntdekken(platen[7], NU) && kanOntdekken(platen[0], NU));
  assert.deepEqual(vulKrat(platen, 'freak', s, { nu: NU, zonder: new Set(['1', '2', '3']) }), []);
});

test('Smaak zonder model uit de collectie, en het antwoord van het model', () => {
  const s = smaakVan({ artiesten: [['Tony Allen', 20, 10]], albums: [], stijlen: {} });
  const st = stijlenUitCollectie([plaat('a', 'Tony Allen', ['Afrobeat'])], s);
  assert.ok(st.Afrobeat.w > 0.4 && st.Afrobeat.zoals[0] === 'Tony Allen');
  const vraag = smaakVraag({ artiesten: [['Tony Allen', 20.4, 10]] }, [plaat('a', 'X', ['Afrobeat'], { genres: ['Jazz'] })]);
  assert.deepEqual(vraag, { artiesten: ['Tony Allen (20h)'], stijlen: ['Afrobeat', 'Jazz'] });
  const uit = stijlenUitAntwoord({ stijlen: [{ stijl: 'Afrobeat', gewicht: 1.4, zoals: ['Tony Allen'] }, { stijl: 'Verzonnen', gewicht: 1, zoals: [] }] }, vraag.stijlen);
  assert.deepEqual(uit, { Afrobeat: { w: 1, zoals: ['Tony Allen'] } });
});

test('Stapels van de week: vast binnen de week, nieuw de week erna, geen plaat dubbel', async () => {
  const { weekVan, stapelsVanDeWeek } = await import('../js/ontdek.js');
  assert.equal(weekVan(new Date(2026, 11, 28, 12).getTime()), '2026-W53');
  assert.equal(weekVan(new Date(2027, 0, 3, 12).getTime()), '2026-W53');
  assert.equal(weekVan(new Date(2027, 0, 4, 12).getTime()), '2027-W01');
  assert.equal(weekVan(new Date(2026, 0, 1, 12).getTime()), '2026-W01');
  const s = smaakVan({ artiesten: [], albums: [], stijlen: { Fusion: { w: 0.8, zoals: [] } } });
  const platen = Array.from({ length: 60 }, (_, i) => plaat(`p${i}`, `A${i}`, i % 2 ? ['Fusion'] : ['Pop'], { jaar: 1960 + (i % 30) }));
  const ma = new Date(2026, 11, 28, 9).getTime();
  const a = stapelsVanDeWeek(platen, s, { nu: ma });
  const b = stapelsVanDeWeek(platen, s, { nu: ma + 4 * 86400000 });
  const c = stapelsVanDeWeek(platen, s, { nu: ma + 7 * 86400000 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.themas, c.themas);
  const alle = Object.entries(a.themas).filter(([id]) => id !== 'verras').flatMap(([, k]) => k).map((k) => k.id);
  assert.equal(new Set(alle).size, alle.length);
  assert.ok(a.themas.freak.length && a.themas.verras.length);
});

test('Pa\'s plaat: oud, nooit gedraaid, artiest onbekend, past goed; drie per stapel', async () => {
  const { stapelsVanDeWeek, kiesPasPlaat, STAPEL_GROOTTE } = await import('../js/ontdek.js');
  assert.equal(STAPEL_GROOTTE, 3);
  const s = smaakVan({ artiesten: [['Tony Allen', 39, 13]], albums: [], stijlen: { Afrobeat: { w: 0.9, zoals: ['Tony Allen'] }, Schlager: { w: -0.9, zoals: [] }, Fusion: { w: 0.4, zoals: [] } } });
  const platen = [
    plaat('bekend', 'Tony Allen', ['Afrobeat'], { jaar: 1979 }),
    plaat('nieuw', 'Kokoroko', ['Afrobeat'], { jaar: 2019 }),
    plaat('gedraaid', 'Fela Kuti', ['Afrobeat'], { jaar: 1977, gedraaid: 2 }),
    plaat('slecht', 'Heino', ['Schlager'], { jaar: 1972 }),
    plaat('goed', 'Orchestre Poly-Rythmo', ['Afrobeat'], { jaar: 1975 }),
    plaat('redelijk', 'Weather Report', ['Fusion'], { jaar: 1977 }),
  ];
  const pa = kiesPasPlaat(platen, s, { nu: NU });
  assert.equal(pa.id, 'goed');
  assert.match(pa.reden, /Afrobeat/);
  const veel = Array.from({ length: 30 }, (_, i) => plaat(`f${i}`, `F${i}`, ['Fusion'], { jaar: 1970 }));
  const w = stapelsVanDeWeek([...platen, ...veel], s, { nu: NU });
  assert.ok(Object.values(w.themas).every((k) => k.length <= 3));
  assert.equal(w.pa.id, 'goed');
  assert.equal(kiesPasPlaat([plaat('x', 'Y', ['Schlager'], { jaar: 2010 })], s, { nu: NU }), null);
});

test('Markeringen: oude houden, twijfel, bewaren en niet nu vervallen, weg wordt het label', async () => {
  const { markeringenBijwerken, gewichtVan, zetWeg } = await import('../js/markering.js');
  const weg = { id: 'a', oordeel: 'weg', beoordeeld: 123 };
  assert.equal(markeringenBijwerken(weg), true);
  assert.deepEqual(weg, { id: 'a', weg: 123 });
  const rest = { id: 'b', oordeel: 'houden', beoordeeld: 5, stapel: 9, nietNu: 7, rating: 3 };
  assert.equal(markeringenBijwerken(rest), true);
  assert.deepEqual(rest, { id: 'b', rating: 3 });
  assert.equal(markeringenBijwerken(rest), false);
  assert.equal(gewichtVan({ rating: 5 }), 1);
  assert.equal(gewichtVan({ rating: 1 }), -1);
  assert.equal(gewichtVan({ rating: 3 }), 0);
  assert.equal(gewichtVan({ rating: 2, favoriet: true }), 1);
  assert.equal(gewichtVan({ rating: 5, weg: 1 }), -1);
  assert.equal(gewichtVan({}), 0);
  const p = zetWeg({ id: 'c' }, true);
  assert.ok(p.weg > 0);
  assert.equal('weg' in zetWeg(p, false), false);
});

test('Trash or cash: lage sterren mogen erin, vier sterren of favoriet niet', () => {
  const s = smaakVan({ artiesten: [], albums: [], stijlen: { Fusion: { w: 0.8, zoals: [] } } });
  const platen = [
    plaat('1', 'A', ['Fusion'], { rating: 1 }),
    plaat('2', 'B', ['Fusion'], { rating: 4 }),
    plaat('3', 'C', ['Fusion']),
    plaat('4', 'D', ['Fusion'], { rating: 2, favoriet: true }),
  ];
  const ids = vulKrat(platen, 'trash', s, { nu: NU }).map((k) => k.id);
  assert.deepEqual(ids, ['1']);
});
