// Discogs: platen opzoeken en aan de eigen collectie toevoegen.
// De persoonlijke token blijft op de telefoon (localStorage).
import { splitsDiscogsTitel } from './match.js';

const API = 'https://api.discogs.com';
// Discogs staat 60 verzoeken per minuut toe; we houden ruim afstand.
const TUSSENPOOS = 1100;

// De zoekopdrachten die we na elkaar proberen, de meest gerichte eerst.
// gelezen.formaat 'cd' zoekt cd's, anders vinyl.
export function zoekParams(gelezen) {
  const lijst = [];
  const basis = { type: 'release', format: gelezen.formaat === 'cd' ? 'CD' : 'Vinyl', per_page: '10' };
  if (gelezen.catalogusnummer) {
    const p = { ...basis, catno: gelezen.catalogusnummer };
    if (gelezen.artiest) p.artist = gelezen.artiest;
    lijst.push(p);
  }
  if (gelezen.artiest && gelezen.titel) {
    lijst.push({ ...basis, artist: gelezen.artiest, release_title: gelezen.titel });
  }
  const vrij = [gelezen.artiest, gelezen.titel].filter(Boolean).join(' ') || gelezen.tekst;
  if (vrij) lijst.push({ ...basis, q: vrij });
  return lijst;
}

// 'cd' of 'lp' uit de formaten van Discogs; null als het geen van beide is.
export function formaatUit(formaten = []) {
  if (formaten.includes('CD')) return 'cd';
  if (formaten.includes('Vinyl')) return 'lp';
  return null;
}

// Een zoekresultaat omzetten naar de velden die we bij een plaat bewaren.
export function naarPlaat(k) {
  const { artiest, titel } = splitsDiscogsTitel(k.title);
  const formaat = formaatUit(k.format);
  return {
    ...(formaat ? { formaat } : {}),
    discogsId: k.id,
    masterId: k.master_id || null,
    artiest,
    titel,
    jaar: Number(k.year) || null,
    label: k.label?.[0] ?? '',
    catno: k.catno ?? '',
    genres: k.genre ?? [],
    stijlen: k.style ?? [],
    land: k.country ?? '',
    hoes: k.cover_image || k.thumb || '',
    discogsUrl: k.uri ? `https://www.discogs.com${k.uri}` : '',
  };
}

// Een exemplaar uit de eigen collectie, met de beoordeling (0 = geen) en de notitie.
export function exemplaarVan(r, notitieVeld = null) {
  const b = r.basic_information ?? {};
  const notitie = (r.notes ?? []).find((n) => n.field_id === notitieVeld)?.value ?? '';
  const naam = (a) => String(a.name ?? '').replace(/ \(\d+\)$/, '');
  return {
    instanceId: r.instance_id,
    releaseId: r.id ?? b.id,
    masterId: b.master_id || null,
    mapId: r.folder_id,
    rating: r.rating || 0,
    notitie,
    artiest: (b.artists ?? []).map(naam).join(', '),
    titel: b.title ?? '',
    jaar: b.year || null,
    label: b.labels?.[0]?.name ?? '',
    catno: b.labels?.[0]?.catno ?? '',
    hoes: b.cover_image || b.thumb || '',
  };
}

// Een plaat in de eigen collectie zoeken: eerst precies deze persing, dan een
// andere persing van hetzelfde album (master). Exemplaren die al bij een andere
// plaat horen (bezet: instance-id's), tellen niet mee.
export function vindInCollectie(collectie, { discogsId, masterId }, bezet = new Set()) {
  const vrij = collectie.filter((e) => !bezet.has(e.instanceId));
  return vrij.find((e) => e.releaseId === discogsId) ?? (masterId ? vrij.find((e) => e.masterId === masterId) : null) ?? null;
}

// Discogs-opmaak in een profieltekst ([a=Naam], [l123], [b]…[/b], [url=…]tekst[/url]) naar gewone tekst.
export function gewoneTekst(tekst = '') {
  return String(tekst)
    .replace(/\[(?:a|l|m|r)=([^\]]+)\]/g, '$1')
    .replace(/\[(?:a|l|m|r)\d+\]/g, '')
    .replace(/\[url=[^\]]*\]([^[]*)\[\/url\]/g, '$1')
    .replace(/\[\/?[a-z]+\]/gi, '')
    .replace(/\r/g, '')
    .trim();
}

const wacht = (ms) => new Promise((ok) => setTimeout(ok, ms));

export class Discogs {
  constructor(token, haal = (...a) => fetch(...a)) {
    this.token = token;
    this.haal = haal;
    this.wachtrij = [];
    this.pompt = false;
    this.tussenpoos = TUSSENPOOS;
    this.laatste = 0;
    this.gebruiker = null;
  }

  // Alle verzoeken gaan via één rij, met een vaste tussenpoos. Verzoeken van de
  // gebruiker (zoeken, een release openen) gaan voor het synchroniseren op de
  // achtergrond; wat al onderweg is mag eerst af.
  verzoek(pad, opties = {}, achtergrond = false) {
    return new Promise((ok, fout) => {
      this.wachtrij.push({ pad, opties, achtergrond, ok, fout });
      this.pomp();
    });
  }

  async pomp() {
    if (this.pompt) return;
    this.pompt = true;
    try {
      while (this.wachtrij.length) {
        const eerste = this.wachtrij.findIndex((t) => !t.achtergrond);
        const [taak] = this.wachtrij.splice(Math.max(eerste, 0), 1);
        try {
          taak.ok(await this.uitvoer(taak.pad, taak.opties));
        } catch (e) {
          taak.fout(e);
        }
      }
    } finally {
      this.pompt = false;
    }
  }

  async uitvoer(pad, opties) {
    for (let poging = 0; poging < 4; poging++) {
      const nu = Date.now();
      const wachten = this.laatste + this.tussenpoos - nu;
      if (wachten > 0) await wacht(wachten);
      this.laatste = Date.now();
      const antwoord = await this.haal(API + pad, {
        ...opties,
        headers: { Authorization: `Discogs token=${this.token}`, ...(opties.headers ?? {}) },
      });
      if (antwoord.status === 429) {
        await wacht(5000 * (poging + 1));
        continue;
      }
      if (antwoord.status === 401) throw new Error('Discogs-token klopt niet');
      if (!antwoord.ok) throw new Error(`Discogs gaf fout ${antwoord.status}`);
      return antwoord.status === 204 ? null : antwoord.json();
    }
    throw new Error('Discogs is even te druk');
  }

  async identiteit() {
    if (!this.gebruiker) {
      const ik = await this.verzoek('/oauth/identity');
      this.gebruiker = ik.username;
    }
    return this.gebruiker;
  }

  // Zoekt kandidaten bij wat er gelezen is; stopt bij de eerste zoekopdracht met resultaten.
  async zoek(gelezen) {
    for (const params of zoekParams(gelezen)) {
      const json = await this.verzoek(`/database/search?${new URLSearchParams(params)}`);
      if (json.results?.length) return json.results;
    }
    return [];
  }

  // De hele eigen collectie (alle mappen), 100 per verzoek.
  async collectie() {
    const gebruiker = encodeURIComponent(await this.identiteit());
    const veld = await this.notitieVeld().catch(() => null);
    const uit = [];
    for (let pagina = 1; pagina <= 100; pagina++) {
      const json = await this.verzoek(`/users/${gebruiker}/collection/folders/0/releases?per_page=100&page=${pagina}`, {}, true);
      for (const r of json.releases ?? []) uit.push(exemplaarVan(r, veld));
      if (pagina >= (json.pagination?.pages ?? 1)) break;
    }
    return uit;
  }

  // Het id van het notitieveld ("Notes") in de collectie.
  async notitieVeld() {
    if (this.veld === undefined) {
      const gebruiker = encodeURIComponent(await this.identiteit());
      const json = await this.verzoek(`/users/${gebruiker}/collection/fields`, {}, true);
      const velden = json.fields ?? [];
      const veld = velden.find((v) => /^notes$/i.test(v.name)) ?? velden.find((v) => v.type === 'textarea');
      this.veld = veld?.id ?? null;
    }
    return this.veld;
  }

  exemplaarPad(gebruiker, { mapId, releaseId, instanceId }) {
    return `/users/${encodeURIComponent(gebruiker)}/collection/folders/${mapId}/releases/${releaseId}/instances/${instanceId}`;
  }

  // Beoordeling 0 (geen) tot 5 sterren.
  async zetBeoordeling(exemplaar, rating) {
    const gebruiker = await this.identiteit();
    await this.verzoek(this.exemplaarPad(gebruiker, exemplaar), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating: Math.max(0, Math.min(5, Math.round(rating))) }),
    }, true);
  }

  async zetNotitie(exemplaar, tekst) {
    const veld = await this.notitieVeld();
    if (veld == null) throw new Error('Geen notitieveld in Discogs');
    const gebruiker = await this.identiteit();
    await this.verzoek(`${this.exemplaarPad(gebruiker, exemplaar)}/fields/${veld}?${new URLSearchParams({ value: tekst })}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: tekst }),
    }, true);
  }

  // De laagste prijs op de marktplaats en hoeveel er te koop zijn.
  async marktprijs(id) {
    const json = await this.verzoek(`/marketplace/stats/${id}?curr_abbr=EUR`, {}, true);
    return { waarde: json?.lowest_price?.value ?? null, munt: json?.lowest_price?.currency ?? 'EUR', teKoop: json?.num_for_sale ?? 0 };
  }

  release(id) {
    return this.verzoek(`/releases/${id}`);
  }

  artiest(id) {
    return this.verzoek(`/artists/${id}`);
  }

  async inCollectie(releaseId) {
    const gebruiker = await this.identiteit();
    const json = await this.verzoek(`/users/${encodeURIComponent(gebruiker)}/collection/releases/${releaseId}`, {}, true);
    return json.releases ?? [];
  }

  // Voegt een plaat toe aan de map "Uncategorized" (1), tenzij hij er al in staat.
  async voegToe(releaseId) {
    const al = await this.inCollectie(releaseId);
    if (al.length) return { instanceId: al[0].instance_id, mapId: al[0].folder_id, nieuw: false };
    const gebruiker = await this.identiteit();
    const json = await this.verzoek(
      `/users/${encodeURIComponent(gebruiker)}/collection/folders/1/releases/${releaseId}`,
      { method: 'POST' },
      true,
    );
    return { instanceId: json.instance_id, mapId: 1, nieuw: true };
  }

  // Haalt een exemplaar uit de collectie, in welke map het inmiddels ook staat.
  async verwijder(releaseId, instanceId) {
    const exemplaar = (await this.inCollectie(releaseId)).find((r) => r.instance_id === instanceId);
    if (!exemplaar) return false;
    const gebruiker = await this.identiteit();
    await this.verzoek(
      `/users/${encodeURIComponent(gebruiker)}/collection/folders/${exemplaar.folder_id}/releases/${releaseId}/instances/${instanceId}`,
      { method: 'DELETE' },
      true,
    );
    return true;
  }
}

// Alle afbeeldingen van een release (voorkant, achterkant, binnenhoes, labels),
// de hoofdafbeelding eerst. Discogs geeft ze alleen mee met een token.
export function artworkVan(release) {
  const beelden = (release?.images ?? [])
    .filter((b) => b?.uri)
    .map((b) => ({ groot: b.uri, klein: b.uri150 || b.uri, breed: b.width || 0, hoog: b.height || 0, hoofd: b.type === 'primary' }));
  return [...beelden.filter((b) => b.hoofd), ...beelden.filter((b) => !b.hoofd)];
}
