// Discogs: platen opzoeken en aan de eigen collectie toevoegen.
// De persoonlijke token blijft op de telefoon (localStorage).
import { splitsDiscogsTitel } from './match.js';

const API = 'https://api.discogs.com';
// Discogs staat 60 verzoeken per minuut toe; we houden ruim afstand.
const TUSSENPOOS = 1100;

// De zoekopdrachten die we na elkaar proberen, de meest gerichte eerst.
export function zoekParams(gelezen) {
  const lijst = [];
  const basis = { type: 'release', format: 'Vinyl', per_page: '10' };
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

// Een zoekresultaat omzetten naar de velden die we bij een plaat bewaren.
export function naarPlaat(k) {
  const { artiest, titel } = splitsDiscogsTitel(k.title);
  return {
    discogsId: k.id,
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

const wacht = (ms) => new Promise((ok) => setTimeout(ok, ms));

export class Discogs {
  constructor(token, haal = (...a) => fetch(...a)) {
    this.token = token;
    this.haal = haal;
    this.rij = Promise.resolve();
    this.laatste = 0;
    this.gebruiker = null;
  }

  // Alle verzoeken gaan via één rij, met een vaste tussenpoos.
  verzoek(pad, opties = {}) {
    const taak = this.rij.then(async () => {
      for (let poging = 0; poging < 4; poging++) {
        const nu = Date.now();
        const wachten = this.laatste + TUSSENPOOS - nu;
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
    });
    this.rij = taak.catch(() => {});
    return taak;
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

  async inCollectie(releaseId) {
    const gebruiker = await this.identiteit();
    const json = await this.verzoek(`/users/${encodeURIComponent(gebruiker)}/collection/releases/${releaseId}`);
    return json.releases ?? [];
  }

  // Voegt een plaat toe aan de map "Uncategorized" (1), tenzij hij er al in staat.
  async voegToe(releaseId) {
    const al = await this.inCollectie(releaseId);
    if (al.length) return { instanceId: al[0].instance_id, nieuw: false };
    const gebruiker = await this.identiteit();
    const json = await this.verzoek(
      `/users/${encodeURIComponent(gebruiker)}/collection/folders/1/releases/${releaseId}`,
      { method: 'POST' },
    );
    return { instanceId: json.instance_id, nieuw: true };
  }

  // Haalt een exemplaar uit de collectie, in welke map het inmiddels ook staat.
  async verwijder(releaseId, instanceId) {
    const exemplaar = (await this.inCollectie(releaseId)).find((r) => r.instance_id === instanceId);
    if (!exemplaar) return false;
    const gebruiker = await this.identiteit();
    await this.verzoek(
      `/users/${encodeURIComponent(gebruiker)}/collection/folders/${exemplaar.folder_id}/releases/${releaseId}/instances/${instanceId}`,
      { method: 'DELETE' },
    );
    return true;
  }
}
