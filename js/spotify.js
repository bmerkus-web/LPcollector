// Digitaal draaien: het album of een nummer vinden op Spotify, en anders bij
// Apple Music, op YouTube of via zoeklinks. Inloggen bij Spotify gaat met PKCE: er staat geen geheim in de
// app en de tokens blijven op dit apparaat (localStorage).

export const CLIENT_ID = '4bbd14bf2f51431ab449ddd0584863ca';
export const REDIRECT_SITE = 'https://bmerkus-web.github.io/LPcollector/';
const ACCOUNTS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
// Een vast land: market=from_token geeft sinds eind 2026 "403 Insufficient client scope".
const MARKT = 'NL';
const SCOPE = 'user-read-private';
// Voor de playlist van de week: een privé playlist maken en vullen.
export const SCOPE_PLAYLIST = 'playlist-modify-private';

// Het adres waar Spotify na het inloggen naar terugstuurt. Op de site precies
// het adres uit het Spotify-dashboard.
export function redirectVoor(loc) {
  if (loc.hostname === 'bmerkus-web.github.io') return REDIRECT_SITE;
  return loc.origin + loc.pathname.replace(/index\.html$/, '');
}

const TEKENS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
export function willekeurig(lengte = 64) {
  const bytes = crypto.getRandomValues(new Uint8Array(lengte));
  return Array.from(bytes, (b) => TEKENS[b % TEKENS.length]).join('');
}

export function base64url(buffer) {
  let tekst = '';
  for (const b of new Uint8Array(buffer)) tekst += String.fromCharCode(b);
  return btoa(tekst).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function challengeVan(verifier) {
  return base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
}

export function inlogUrl({ redirect, challenge, state }) {
  const p = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: redirect,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
    scope: `${SCOPE} ${SCOPE_PLAYLIST}`,
  });
  return `${ACCOUNTS}/authorize?${p}`;
}

// ---------- Links ----------
export const albumLink = (id) => `https://open.spotify.com/album/${id}`;
export const nummerLink = (id) => `https://open.spotify.com/track/${id}`;
export const zoekLink = (artiest, titel) => `https://open.spotify.com/search/${encodeURIComponent([artiest, titel].filter(Boolean).join(' '))}`;

// ---------- Vergelijken ----------
const zonderAccenten = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const EXTRA = /\b(remaster(ed)?|remix(ed)?|deluxe|edition|version|anniversary|expanded|mono|stereo|bonus|reissue|\d{4})\b/;

export function normTitel(s) {
  let t = zonderAccenten(s)
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
  // "Animals - 2018 Remix", "Rumours - Super Deluxe": het stuk na het streepje weg.
  t = t.split(/\s[-–]\s/).filter((deel, i) => i === 0 || !EXTRA.test(deel)).join(' ');
  return t.replace(/&/g, ' and ').replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function normArtiest(s) {
  return zonderAccenten(s)
    .replace(/\s\(\d+\)$/, '')
    .replace(/\*$/, '')
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function woorden(t) {
  return new Set(t.split(' ').filter(Boolean));
}

function titelScore(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 3;
  if (a.startsWith(`${b} `) || b.startsWith(`${a} `)) return 2;
  const wa = woorden(a);
  const wb = woorden(b);
  const samen = [...wa].filter((w) => wb.has(w)).length;
  return samen / new Set([...wa, ...wb]).size >= 0.6 ? 1 : 0;
}

function artiestKlopt(plaatArtiest, namen) {
  const a = normArtiest(plaatArtiest);
  if (!a || a === 'various') return true;
  return namen.some((naam) => {
    const n = normArtiest(naam);
    if (!n) return false;
    if (n === a) return true;
    const kort = n.length < a.length ? n : a;
    const lang = n.length < a.length ? a : n;
    return kort.length >= 3 && (lang.startsWith(`${kort} `) || lang.includes(` ${kort} `) || lang.endsWith(` ${kort}`));
  });
}

// Het album uit de zoekresultaten dat bij de plaat past, of null.
// Albums in de vorm van Spotify: { name, artists: [{ name }], album_type, release_date }.
export function kiesAlbum(albums, { artiest, titel, jaar }) {
  const t = normTitel(titel);
  let beste = null;
  let besteScore = 0;
  for (const al of albums ?? []) {
    if (!al) continue;
    if (!artiestKlopt(artiest, (al.artists ?? []).map((x) => x.name))) continue;
    let score = titelScore(t, normTitel(al.name));
    if (!score) continue;
    if (al.album_type === 'album') score += 0.5;
    if (al.album_type === 'compilation' && normArtiest(artiest) !== 'various') score -= 0.5;
    if (jaar && String(al.release_date ?? '').startsWith(String(jaar))) score += 0.3;
    if (score > besteScore) {
      beste = al;
      besteScore = score;
    }
  }
  return besteScore >= 1 ? beste : null;
}

// Voor elk nummer van de plaat de index van hetzelfde nummer op Spotify, of -1.
export function koppelNummers(plaatTitels, spotifyTitels) {
  const sp = spotifyTitels.map(normTitel);
  const gebruikt = new Set();
  const uit = plaatTitels.map((titel) => {
    const t = normTitel(titel);
    let i = sp.findIndex((s, j) => !gebruikt.has(j) && s === t);
    if (i < 0) i = sp.findIndex((s, j) => !gebruikt.has(j) && t && s && (s.startsWith(`${t} `) || t.startsWith(`${s} `)));
    if (i >= 0) gebruikt.add(i);
    return i;
  });
  // Evenveel nummers: wat niet op naam te vinden is, op volgorde.
  if (plaatTitels.length === spotifyTitels.length) {
    uit.forEach((i, n) => {
      if (i < 0 && !gebruikt.has(n)) {
        uit[n] = n;
        gebruikt.add(n);
      }
    });
  }
  return uit;
}

// ---------- Andere diensten ----------
export const DIENSTEN = {
  spotify: 'Spotify',
  appleMusic: 'Apple Music',
  youtubeMusic: 'YouTube Music',
  deezer: 'Deezer',
  bandcamp: 'Bandcamp',
};

// Het album-id uit een gedeelde Spotify-link (Delen → Link kopiëren) of een spotify:album:-adres.
export function spotifyIdVan(tekst) {
  return String(tekst ?? '').match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?album\/([A-Za-z0-9]{10,})|spotify:album:([A-Za-z0-9]{10,})/)?.slice(1).find(Boolean) ?? null;
}

// Zoekresultaten van Apple (iTunes Search) in de vorm van Spotify-albums.
export function appleAlsAlbums(json) {
  return (json?.results ?? []).filter((r) => r.collectionViewUrl).map((r) => ({
    name: r.collectionName,
    artists: [{ name: r.artistName }],
    album_type: /compilation/i.test(r.collectionType ?? '') ? 'compilation' : 'album',
    release_date: r.releaseDate ?? '',
    url: r.collectionViewUrl,
  }));
}

// YouTube-video's die Discogs bij een release heeft.
export function videosVan(release) {
  return (release?.videos ?? []).map((v) => v.uri).filter((u) => /youtu\.?be/.test(u ?? ''));
}

// Zoekt het album bij Apple Music (zonder account te doorzoeken): eerst op
// artiest en titel, en anders in de albums van de artiest.
export async function zoekElders({ artiest, titel, jaar }, doeFetch = globalThis.fetch.bind(globalThis)) {
  const haal = async (pad, velden) => {
    const r = await doeFetch(`https://itunes.apple.com/${pad}?${new URLSearchParams({ country: 'NL', ...velden })}`);
    if (!r.ok) throw new Error(`Apple ${r.status}`);
    return r.json();
  };
  const gevonden = (album) => (album ? [{ dienst: 'appleMusic', url: album.url.replace(/[?&]uo=\d+$/, '') }] : []);
  const plaat = { artiest, titel, jaar };
  let album = kiesAlbum(appleAlsAlbums(await haal('search', { term: [artiest, titel].filter(Boolean).join(' '), entity: 'album', limit: '25' })), plaat);
  if (album || !artiest) return gevonden(album);
  const artiesten = (await haal('search', { term: artiest, entity: 'musicArtist', limit: '3' })).results ?? [];
  const wie = artiesten.find((a) => normArtiest(a.artistName) === normArtiest(artiest));
  if (!wie) return [];
  album = kiesAlbum(appleAlsAlbums(await haal('lookup', { id: String(wie.artistId), entity: 'album', limit: '200' })), plaat);
  return gevonden(album);
}

// Zoeklinks bij andere diensten.
export function zoekLinks(artiest, titel) {
  const q = encodeURIComponent([artiest, titel].filter(Boolean).join(' '));
  return [
    { dienst: 'spotify', url: `https://open.spotify.com/search/${q}` },
    { dienst: 'youtubeMusic', url: `https://music.youtube.com/search?q=${q}` },
    { dienst: 'deezer', url: `https://www.deezer.com/search/${q}` },
    { dienst: 'bandcamp', url: `https://bandcamp.com/search?q=${q}` },
  ];
}

// ---------- Spotify-verbinding ----------
// De opslag bewaart het token en tijdens het inloggen de PKCE-gegevens
// (haal, bewaar, haalPkce, bewaarPkce).
export class Spotify {
  constructor(opslag, doeFetch = globalThis.fetch.bind(globalThis)) {
    this.opslag = opslag;
    this.fetch = doeFetch;
  }

  // Een token van voor de scope (eind 2026) telt niet: dan opnieuw koppelen.
  get gekoppeld() {
    const t = this.opslag.haal();
    return !!t?.ververs && String(t.scope ?? '').split(' ').includes(SCOPE);
  }

  // Mag de app playlists maken? Een koppeling van vóór de playlist niet.
  get magPlaylist() {
    return this.gekoppeld && String(this.opslag.haal()?.scope ?? '').split(' ').includes(SCOPE_PLAYLIST);
  }

  // Het adres om naartoe te gaan om in te loggen.
  async begin(redirect, terug = null) {
    const verifier = willekeurig();
    const state = willekeurig(24);
    this.opslag.bewaarPkce({ verifier, state, redirect, terug });
    return inlogUrl({ redirect, challenge: await challengeVan(verifier), state });
  }

  // Terug van Spotify met ?code=…&state=…; geeft de opgeslagen 'terug' (of true) bij succes.
  async rondAf(params) {
    const pkce = this.opslag.haalPkce();
    this.opslag.bewaarPkce(null);
    if (params.get('error')) throw new Error('Spotify-koppeling geweigerd');
    if (!pkce || params.get('state') !== pkce.state) throw new Error('Spotify-koppeling verlopen, probeer opnieuw');
    await this.tokenVerzoek({
      grant_type: 'authorization_code',
      code: params.get('code'),
      redirect_uri: pkce.redirect,
      client_id: CLIENT_ID,
      code_verifier: pkce.verifier,
    });
    return pkce.terug ?? true;
  }

  async tokenVerzoek(velden) {
    const r = await this.fetch(`${ACCOUNTS}/api/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(velden),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) {
      // Ververstoken ongeldig: opnieuw koppelen.
      if (velden.grant_type === 'refresh_token' && json.error === 'invalid_grant') this.opslag.bewaar(null);
      throw new Error(`Spotify: ${json.error_description || json.error || r.status}`);
    }
    const oud = this.opslag.haal();
    const token = {
      toegang: json.access_token,
      ververs: json.refresh_token || oud?.ververs,
      verloopt: Date.now() + (json.expires_in ?? 3600) * 1000,
      scope: json.scope ?? oud?.scope ?? '',
    };
    this.opslag.bewaar(token);
    return token;
  }

  async toegang(vernieuw = false) {
    const t = this.opslag.haal();
    if (!t?.ververs) throw new Error('Niet gekoppeld met Spotify');
    if (!vernieuw && t.toegang && t.verloopt - 60000 > Date.now()) return t.toegang;
    return (await this.tokenVerzoek({ grant_type: 'refresh_token', refresh_token: t.ververs, client_id: CLIENT_ID })).toegang;
  }

  // Een verzoek aan de API; opties: method en body (wordt JSON).
  async verzoek(pad, opties = {}, poging = 0) {
    const headers = { Authorization: `Bearer ${await this.toegang(poging > 0 && this.laatste === 401)}` };
    const init = { headers };
    if (opties.method) init.method = opties.method;
    if (opties.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opties.body);
    }
    const r = await this.fetch(`${API}${pad}`, init);
    this.laatste = r.status;
    if (r.status === 401 && poging === 0) return this.verzoek(pad, opties, 1);
    if (r.status === 429 && poging < 2) {
      const wacht = Math.min(Number(r.headers?.get?.('Retry-After')) || 2, 10);
      await new Promise((ok) => setTimeout(ok, wacht * 1000));
      return this.verzoek(pad, opties, poging + 1);
    }
    if (!r.ok) {
      const uitleg = (await r.json().catch(() => null))?.error?.message;
      const fout = new Error(`Spotify gaf fout ${r.status}${uitleg ? `: ${uitleg}` : ''}`);
      fout.status = r.status;
      throw fout;
    }
    if (r.status === 204) return null;
    return r.json().catch(() => null);
  }

  // Een nieuwe privé playlist; geeft het id.
  async maakPlaylist(naam, tekst) {
    const json = await this.verzoek('/me/playlists', { method: 'POST', body: { name: naam, description: tekst, public: false } });
    return json.id;
  }

  // Naam, beschrijving en nummers van een bestaande playlist vervangen. Bestaat
  // hij niet meer, dan een fout met weg: true.
  async zetPlaylist(id, { naam, tekst, nummers }) {
    try {
      await this.verzoek(`/playlists/${id}`, { method: 'PUT', body: { name: naam, description: tekst } });
    } catch (fout) {
      if (fout.status === 404) fout.weg = true;
      throw fout;
    }
    const uris = nummers.slice(0, 100).map((n) => `spotify:track:${n}`);
    try {
      await this.verzoek(`/playlists/${id}/items`, { method: 'PUT', body: { uris } });
    } catch (fout) {
      // Het oude adres, voor het geval /items (nog) niet werkt.
      if (fout.status !== 404) throw fout;
      await this.verzoek(`/playlists/${id}/tracks`, { method: 'PUT', body: { uris } });
    }
  }

  async naam() {
    const me = await this.verzoek('/me');
    return me.display_name || me.id;
  }

  async zoekAlbums(artiest, titel) {
    const zoek = async (q) => {
      const p = new URLSearchParams({ q, type: 'album', market: MARKT, limit: '10' });
      return (await this.verzoek(`/search?${p}`)).albums?.items ?? [];
    };
    const gericht = await zoek([titel && `album:${titel}`, artiest && normArtiest(artiest) !== 'various' && `artist:${artiest}`].filter(Boolean).join(' '));
    return gericht.length ? gericht : zoek([artiest, titel].filter(Boolean).join(' '));
  }

  // Het passende album voor een plaat, of null.
  async vindAlbum(plaat) {
    return kiesAlbum(await this.zoekAlbums(plaat.artiest, plaat.titel), plaat);
  }

  async nummers(albumId) {
    const json = await this.verzoek(`/albums/${albumId}/tracks?${new URLSearchParams({ limit: '50', market: MARKT })}`);
    return (json.items ?? []).map((t) => ({ id: t.id, naam: t.name, ms: t.duration_ms }));
  }
}

// Wat de app vraagt als je terugkomt van Spotify. Was het album nog onbekend en
// zocht je het net op: één keer per plaat de albumlink. Anders, na echt
// luisteren (niet meteen terug), sterren geven.
export function naTerugkomst(p, { zocht = null, luisterde = null, nu = Date.now() } = {}) {
  const onbekend = !p.spotify?.album && !p.spotify?.zelf;
  if (zocht && nu - zocht < 10 * 60 * 1000 && onbekend && !p.spotifyGevraagd) return 'album';
  const duur = luisterde ? nu - luisterde : 0;
  if (duur > 45 * 1000 && duur < 6 * 3600 * 1000) return 'sterren';
  return null;
}
