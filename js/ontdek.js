// Ontdekken: de eigen collectie opnieuw leren kennen, met thema's en een krat om
// doorheen te vegen. De smaak komt uit de luistergeschiedenis van Spotify.
import { normArtiest, normTitel } from './spotify.js';

const UUR = 3600 * 1000;
const DAG = 24 * UUR;
const JAAR = 365.25 * DAG;

// ---------- Spotify-export inlezen ----------

// Bestanden uit de export die iets over de smaak zeggen.
export const isLuisterBestand = (naam) => /Streaming_?History_(Audio|music)_[^/]*\.json$/i.test(naam) || /(^|\/)YourLibrary\.json$/i.test(naam);

export function nieuweTelling() {
  return { artiesten: new Map(), albums: new Map(), kort: [], uitgebreid: false, bewaard: { artiesten: new Set(), albums: new Set() } };
}

// Eén bestand meetellen. Er zijn twee soorten geschiedenis: de uitgebreide (alle
// jaren) en de korte (het laatste jaar). Is de uitgebreide er, dan telt de korte niet.
export function telBestand(telling, naam, json) {
  if (/YourLibrary\.json$/i.test(naam)) {
    for (const a of json.artists ?? []) telling.bewaard.artiesten.add(normArtiest(a.name));
    for (const a of json.albums ?? []) telling.bewaard.albums.add(albumSleutel(a.artist, a.album));
    return;
  }
  if (!Array.isArray(json)) return;
  if (/Streaming_History_Audio/i.test(naam)) {
    telling.uitgebreid = true;
    for (const r of json) {
      if (r.master_metadata_album_artist_name) telRij(telling, r.master_metadata_album_artist_name, r.master_metadata_album_album_name, r.ms_played, r.ts);
    }
  } else {
    for (const r of json) if (r.artistName) telling.kort.push(r);
  }
}

const albumSleutel = (artiest, album) => `${normArtiest(artiest)}|${normTitel(album)}`;

function telRij(telling, artiest, album, ms, ts) {
  // Korter dan een halve minuut: overgeslagen, zegt niets.
  if (!(ms >= 30000)) return;
  const sleutel = normArtiest(artiest);
  if (!sleutel) return;
  const a = telling.artiesten.get(sleutel) ?? { naam: artiest, ms: 0, recent: 0, laatst: 0 };
  const t = Date.parse(ts) || 0;
  a.ms += ms;
  a.laatst = Math.max(a.laatst, t);
  a.tijden = a.tijden ?? [];
  a.tijden.push([t, ms]);
  telling.artiesten.set(sleutel, a);
  if (album) {
    const k = albumSleutel(artiest, album);
    telling.albums.set(k, (telling.albums.get(k) ?? 0) + ms);
  }
}

// Het smaakprofiel: per artiest de uren en een score waarin recent luisteren
// zwaarder telt (halveert elke vier jaar). Bewaard artiesten tellen een uur extra.
export function maakProfiel(telling, nu = Date.now()) {
  if (!telling.uitgebreid) {
    for (const r of telling.kort) telRij(telling, r.artistName, null, r.msPlayed, String(r.endTime ?? '').replace(' ', 'T'));
  }
  const rond = (x) => Math.round(x * 10) / 10;
  let totaal = 0;
  const artiesten = [];
  for (const [sleutel, a] of telling.artiesten) {
    totaal += a.ms;
    let score = 0;
    for (const [t, ms] of a.tijden) score += ms * 0.5 ** (Math.max(0, nu - t) / JAAR / 4);
    if (telling.bewaard.artiesten.has(sleutel)) score += UUR;
    if (a.ms >= 10 * 60 * 1000 || telling.bewaard.artiesten.has(sleutel)) artiesten.push([a.naam, rond(a.ms / UUR), rond(score / UUR)]);
  }
  artiesten.sort((p, q) => q[2] - p[2]);
  const albums = [...telling.albums]
    .filter(([k, ms]) => ms >= 20 * 60 * 1000 || telling.bewaard.albums.has(k))
    .sort((p, q) => q[1] - p[1])
    .slice(0, 4000)
    .map(([k, ms]) => [k, rond(ms / UUR)]);
  return { versie: 2, gemaakt: nu, uren: Math.round(totaal / UUR), artiesten: artiesten.slice(0, 4000), albums, stijlen: {}, bron: '' };
}

// ---------- Smaak ----------

// "Bob Marley & The Wailers" en "Bob Marley" horen bij elkaar.
const kernVan = (sleutel) => sleutel.split(/ (?:and|with|feat|featuring|ft|vs|x|y|e) /)[0].trim();

// Het profiel klaargezet om snel in te zoeken.
export function smaakVan(profiel) {
  if (!profiel?.artiesten) return null;
  const artiesten = new Map();
  const kernen = new Map();
  for (const [naam, uren, score] of profiel.artiesten) {
    const sleutel = normArtiest(naam);
    const a = { naam, uren, score };
    if (!artiesten.has(sleutel)) artiesten.set(sleutel, a);
    const kern = kernVan(sleutel);
    if (kern.length >= 3 && !(kernen.get(kern)?.score >= score)) kernen.set(kern, a);
  }
  const stijlen = new Map(Object.entries(profiel.stijlen ?? {}));
  return { artiesten, kernen, albums: new Map(profiel.albums ?? []), stijlen, uren: profiel.uren, bron: profiel.bron };
}

export function artiestIn(smaak, naam) {
  if (!smaak || !naam) return null;
  const sleutel = normArtiest(naam);
  return smaak.artiesten.get(sleutel) ?? smaak.kernen.get(kernVan(sleutel)) ?? null;
}

// De genres en stijlen van een plaat, met hun gewicht: stijlen zeggen meer.
export function termenVan(p) {
  const uit = new Map();
  for (const g of p.genres ?? []) uit.set(g, 0.5);
  for (const s of p.stijlen ?? []) uit.set(s, 1);
  return uit;
}

// Wat de platen in de collectie zelf zeggen: houden, twijfel, weg en "niet nu"
// verschuiven de smaak per stijl een beetje.
export function terugkoppeling(platen, nu = Date.now()) {
  const som = new Map();
  for (const p of platen) {
    let w = 0;
    if (p.oordeel === 'houden') w = 1;
    else if (p.oordeel === 'twijfel') w = -0.3;
    else if (p.oordeel === 'weg') w = -1;
    else if (p.nietNu && nu - p.nietNu < 90 * DAG) w = -0.25;
    if (!w) continue;
    for (const [t, g] of termenVan(p)) {
      const s = som.get(t) ?? { w: 0, n: 0 };
      s.w += w * g;
      s.n += g;
      som.set(t, s);
    }
  }
  const uit = new Map();
  for (const [t, s] of som) uit.set(t, Math.max(-0.5, Math.min(0.5, s.w / (s.n + 3))));
  return uit;
}

const urenTekst = (u) => (u >= 10 ? `${Math.round(u)} uur` : u >= 1 ? `${String(Math.round(u * 10) / 10).replace('.', ',')} uur` : `${Math.max(1, Math.round(u * 60))} min`);

// Hoe goed een plaat bij de smaak past: past van -1 (ver weg) tot 1 (raak),
// met de reden die je ziet.
export function beoordeel(p, smaak, terug = new Map()) {
  const a = artiestIn(smaak, p.artiest);
  const album = smaak?.albums.get(`${normArtiest(p.artiest)}|${normTitel(p.titel)}`) ?? 0;
  let som = 0;
  let gewicht = 0;
  let beste = null;
  for (const [t, g] of termenVan(p)) {
    const s = smaak?.stijlen.get(t);
    const w = (s?.w ?? 0) + (terug.get(t) ?? 0);
    if (!s && !terug.has(t)) continue;
    som += w * g;
    gewicht += g;
    if (s?.zoals?.length && w > 0.2 && (!beste || w * g > beste.w * beste.g)) beste = { t, w, g, zoals: s.zoals };
  }
  const stijl = gewicht ? som / gewicht : 0;
  const artiest = a ? Math.min(1, Math.log1p(a.uren) / Math.log1p(40)) : 0;
  const past = Math.max(-1, Math.min(1, stijl + 0.8 * artiest + (album ? 0.2 : 0)));
  let reden = '';
  if (album >= 0.5) reden = `Dit album ${urenTekst(album)} op Spotify`;
  else if (a && a.uren >= 0.3) reden = `${urenTekst(a.uren)} ${a.naam} op Spotify`;
  else if (beste && past > 0) reden = `${beste.t}, zoals ${beste.zoals.slice(0, 2).join(' en ')}`;
  return { past, stijl, artiest: a, reden, bekend: !!a || gewicht > 0 };
}

// Zonder model: de stijlen van platen van artiesten die je luistert.
export function stijlenUitCollectie(platen, smaak) {
  const som = new Map();
  for (const p of platen) {
    const a = artiestIn(smaak, p.artiest);
    if (!a) continue;
    const w = Math.min(1, Math.log1p(a.uren) / Math.log1p(20));
    for (const [t, g] of termenVan(p)) {
      const s = som.get(t) ?? { w: 0, zoals: [] };
      s.w += w * g;
      if (!s.zoals.includes(a.naam)) s.zoals.push(a.naam);
      som.set(t, s);
    }
  }
  const uit = {};
  for (const [t, s] of som) uit[t] = { w: Math.round(Math.min(1, s.w / 2) * 100) / 100, zoals: s.zoals.slice(0, 2) };
  return uit;
}

// ---------- Thema's ----------

const FREAK = new Set(['Fusion', 'Jazz-Rock', 'Prog Rock', 'Psychedelic Rock', 'Krautrock', 'Free Jazz', 'Avant-garde Jazz', 'Avantgarde', 'Experimental', 'Space Rock', 'Art Rock', 'Free Improvisation', 'Psychedelic', 'Acid Rock', 'Canterbury Scene', 'Modal', 'Space-Age', 'Electronic', 'Zeuhl', 'Symphonic Rock', 'Abstract', 'Musique Concrète']);
const GROOVE = new Set(['Afrobeat', 'Highlife', 'Afro-Cuban', 'Afro-Cuban Jazz', 'Funk', 'Soul-Jazz', 'Jazz-Funk', 'Latin Jazz', 'Salsa', 'Cumbia', 'Bossa Nova', 'MPB', 'Samba', 'Reggae', 'Roots Reggae', 'Dub', 'Ska', 'Rocksteady', 'Calypso', 'Soca', 'Boogaloo', 'Ethio-Jazz', 'Juju', 'Soukous', 'Rumba', 'African', 'Tropical', 'Descarga', 'Guaguancó', 'Son', 'Bolero', 'Batucada', 'Forró', 'Lounge', 'Disco', 'P.Funk', 'Afro-beat']);
const GROOVE_GENRES = new Set(['Latin', 'Reggae']);
const OLDIES = new Set(['Rock & Roll', 'Soul', 'Rhythm & Blues', 'Doo Wop', 'Beat', 'Pop Rock', 'Vocal', 'Ballad', 'Rockabilly', 'Northern Soul', 'Surf', 'Mod', 'Folk Rock', 'Country Rock', 'Classic Rock', 'Chanson', 'Schlager', 'Levenslied', 'Rhythm & Blues', 'Garage Rock', 'Merseybeat', 'Swing', 'Easy Listening', 'Blues Rock', 'Gospel', 'Motown']);
const OLDIE_GENRES = new Set(['Pop', 'Rock', 'Funk / Soul', 'Blues']);

const heeft = (p, set) => (p.stijlen ?? []).some((s) => set.has(s));
const nooit = (p) => !(p.gedraaid > 0);

// Elk thema: welke platen erin passen (met b = beoordeel(p)) en hoe zwaar ze tellen.
export const THEMAS = [
  { id: 'verras', naam: 'Verras me', past: () => true, gewicht: (p, b) => 1 + Math.max(0, b.past) + (nooit(p) ? 1 : 0) },
  { id: 'raak', naam: 'Dicht bij huis', past: (p, b) => b.past >= 0.35, gewicht: (p, b) => b.past ** 2 * (nooit(p) ? 2 : 1) },
  { id: 'freak', naam: 'Freak & fusion', past: (p) => heeft(p, FREAK), gewicht: (p, b) => 1 + 1.5 * Math.max(0, b.past) + (nooit(p) ? 1 : 0) },
  { id: 'groove', naam: 'Wereldgroove', past: (p) => heeft(p, GROOVE) || (p.genres ?? []).some((g) => GROOVE_GENRES.has(g)), gewicht: (p, b) => 1 + 1.5 * Math.max(0, b.past) + (nooit(p) ? 1 : 0) },
  {
    id: 'oldies',
    naam: 'Golden oldies',
    past: (p) => p.jaar >= 1945 && p.jaar <= 1975 && (heeft(p, OLDIES) || ((p.genres ?? []).some((g) => OLDIE_GENRES.has(g)) && !heeft(p, FREAK))),
    gewicht: (p, b) => 1 + Math.max(0, b.past) + (nooit(p) ? 1 : 0),
  },
  { id: 'onbekend', naam: 'Onbekend terrein', past: (p, b) => nooit(p) && !b.artiest && Math.abs(b.past) < 0.35, gewicht: () => 1 },
  {
    id: 'trash',
    naam: 'Trash or cash',
    trash: true,
    past: (p, b) => (b.past <= -0.15 || p.oordeel === 'twijfel') && !p.favoriet && p.oordeel !== 'houden' && !(p.rating >= 4),
    gewicht: (p, b) => 1 - b.past,
  },
];
export const themaVan = (id) => THEMAS.find((t) => t.id === id) ?? THEMAS[0];

// Mag deze plaat nu voorbijkomen? Niet als hij uit de kast is, weg moet, net is
// overgeslagen of net is gedraaid. Een plaat met "twijfel" mag bij Trash or cash.
export function kanOntdekken(p, nu = Date.now()) {
  if (p.nietGezien || p.eruit || p.status === 'bezig') return false;
  if (!p.artiest && !p.titel) return false;
  if (p.oordeel === 'weg') return false;
  if (p.nietNu && nu - p.nietNu < 14 * DAG) return false;
  if (p.laatstGedraaid && nu - p.laatstGedraaid < 30 * DAG) return false;
  return true;
}

// Per thema hoeveel platen erin passen.
export function telThemas(platen, smaak, { nu = Date.now(), terug = terugkoppeling(platen, nu) } = {}) {
  const kandidaten = platen.filter((p) => kanOntdekken(p, nu)).map((p) => [p, beoordeel(p, smaak, terug)]);
  return Object.fromEntries(THEMAS.map((t) => [t.id, kandidaten.filter(([p, b]) => t.past(p, b)).length]));
}

// Een krat: een handvol platen uit het thema, gewogen getrokken, hooguit één per artiest.
export function vulKrat(platen, themaId, smaak, { aantal = 8, nu = Date.now(), rnd = Math.random, terug = terugkoppeling(platen, nu), zonder = new Set() } = {}) {
  const thema = themaVan(themaId);
  const pot = [];
  for (const p of platen) {
    if (zonder.has(p.id) || !kanOntdekken(p, nu)) continue;
    const b = beoordeel(p, smaak, terug);
    if (!thema.past(p, b)) continue;
    pot.push({ p, b, w: Math.max(0.01, thema.gewicht(p, b)) });
  }
  const krat = [];
  const artiesten = new Set();
  while (krat.length < aantal && pot.length) {
    const som = pot.reduce((s, k) => s + k.w, 0);
    let r = rnd() * som;
    let i = 0;
    while (i < pot.length - 1 && r >= pot[i].w) r -= pot[i++].w;
    const [k] = pot.splice(i, 1);
    const wie = normArtiest(k.p.artiest);
    if (wie && wie !== 'various' && artiesten.has(wie)) continue;
    artiesten.add(wie);
    krat.push({ id: k.p.id, reden: k.b.reden, past: k.b.past });
  }
  return krat;
}

// ---------- Smaak via een model ----------

// Wat er aan het model gaat: de meest geluisterde artiesten en de stijlen in de collectie.
export function smaakVraag(profiel, platen, max = 150) {
  const stijlen = new Set();
  for (const p of platen) for (const t of termenVan(p).keys()) stijlen.add(t);
  return {
    artiesten: profiel.artiesten.slice(0, max).map(([naam, uren]) => `${naam} (${Math.round(uren)}h)`),
    stijlen: [...stijlen].sort(),
  };
}

// Het antwoord van het model als stijlen in het profiel: alleen bekende stijlen.
export function stijlenUitAntwoord(json, stijlen) {
  const bekend = new Set(stijlen);
  const uit = {};
  for (const s of json?.stijlen ?? []) {
    if (!bekend.has(s.stijl) || !Number.isFinite(s.gewicht)) continue;
    uit[s.stijl] = { w: Math.round(Math.max(-1, Math.min(1, s.gewicht)) * 100) / 100, zoals: (s.zoals ?? []).filter(Boolean).slice(0, 2) };
  }
  return uit;
}

// ---------- Stapels van de week ----------

// De week van een datum (ISO: begint op maandag), bv. "2026-W52".
export function weekVan(nu = Date.now()) {
  const l = new Date(nu);
  const d = new Date(Date.UTC(l.getFullYear(), l.getMonth(), l.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const jaar = d.getUTCFullYear();
  const nr = Math.ceil(((d - Date.UTC(jaar, 0, 1)) / DAG + 1) / 7);
  return `${jaar}-W${String(nr).padStart(2, '0')}`;
}

// Een vaste reeks toevalsgetallen bij een tekst: dezelfde week geeft dezelfde stapel.
export function zaad(tekst) {
  let h = 1779033703 ^ tekst.length;
  for (let i = 0; i < tekst.length; i++) h = Math.imul(h ^ tekst.charCodeAt(i), 3432918353), h = (h << 13) | (h >>> 19);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Per thema een stapel voor deze week. Een plaat ligt in één themastapel tegelijk,
// zodat ze elkaar niet herhalen: de smalle thema's kiezen eerst. Verras me put uit alles.
// Hoeveel platen er in een stapel liggen, en de versie van de stapels: een andere
// versie geeft deze week nieuwe stapels.
export const STAPEL_GROOTTE = 3;
export const STAPEL_VERSIE = 2;

// Pa's plaat: één plaat van vóór 2000 die je nooit draaide, van een artiest die je
// nauwelijks luistert, in een stijl die goed bij je past. Uit de besten (hooguit vijf,
// vlak bij de beste) kiest de week.
export function kiesPasPlaat(platen, smaak, { nu = Date.now(), terug = terugkoppeling(platen, nu) } = {}) {
  const kandidaten = [];
  for (const p of platen) {
    if (!kanOntdekken(p, nu) || p.gedraaid > 0 || !(p.jaar && p.jaar < 2000)) continue;
    const b = beoordeel(p, smaak, terug);
    if (b.artiest && b.artiest.uren >= 1) continue;
    if (smaak && b.stijl < 0.2) continue;
    kandidaten.push({ p, b });
  }
  if (!kandidaten.length) return null;
  kandidaten.sort((x, y) => y.b.stijl - x.b.stijl);
  const top = kandidaten.slice(0, 5).filter((k) => k.b.stijl >= kandidaten[0].b.stijl - 0.15);
  const k = top[Math.floor(zaad(`${weekVan(nu)}|pa`)() * top.length)];
  return { id: k.p.id, reden: k.b.reden, past: k.b.past };
}

export function stapelsVanDeWeek(platen, smaak, { nu = Date.now(), aantal = STAPEL_GROOTTE } = {}) {
  const week = weekVan(nu);
  const terug = terugkoppeling(platen, nu);
  const gebruikt = new Set();
  const themas = {};
  for (const id of ['freak', 'groove', 'oldies', 'onbekend', 'trash', 'raak', 'verras']) {
    const t = themaVan(id);
    const rnd = zaad(`${week}|${t.id}`);
    const krat = vulKrat(platen, t.id, smaak, { aantal, nu, rnd, terug, zonder: gebruikt });
    // Verras me vult aan uit platen die al in een andere stapel liggen.
    if (t.id === 'verras' && krat.length < aantal) {
      krat.push(...vulKrat(platen, t.id, smaak, { aantal: aantal - krat.length, nu, rnd, terug, zonder: new Set(krat.map((k) => k.id)) }));
    }
    for (const k of krat) gebruikt.add(k.id);
    if (krat.length) themas[t.id] = krat;
  }
  return { versie: STAPEL_VERSIE, week, themas, pa: kiesPasPlaat(platen, smaak, { nu, terug }) };
}
