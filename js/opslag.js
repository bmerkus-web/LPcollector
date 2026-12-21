// Waar de platen bewaard worden: als artifact in de database van de artifact
// (privé per persoon), anders in IndexedDB op het apparaat.
import * as idb from './db.js';
import { alsArtifact, capaciteit } from './omgeving.js';

const lokaal = {
  soort: 'lokaal',
  alle: () => idb.alle('platen'),
  bewaarVeel: (items) => idb.bewaarVeel('platen', items),
  verwijder: (id) => idb.verwijder('platen', id),
  async haalKast() {
    const tekst = localStorage.getItem('lp.kast');
    return tekst ? JSON.parse(tekst) : null;
  },
  async bewaarKast(kast) {
    localStorage.setItem('lp.kast', JSON.stringify(kast));
  },
};

function metTijdslimiet(belofte, ms, melding) {
  let timer;
  const grens = new Promise((_, fout) => { timer = setTimeout(() => fout(new Error(melding)), ms); });
  return Promise.race([belofte, grens]).finally(() => clearTimeout(timer));
}

// Een opslag in de artifact-database, op het privépad van deze persoon.
// Let op: een lijst heeft een oneven aantal delen in het pad, een document een even
// aantal. "data/users/<id>/platen" is dus een document en geen lijst; daarom
// staan de platen in "data/users/<id>/lijsten/platen".
export function artifactOpslag(db, gebruikerId) {
  const basis = `data/users/${gebruikerId}`;
  const platen = `${basis}/lijsten/platen`;
  const kast = `${basis}/lijsten/instellingen/kast`;
  return {
    soort: 'claude',
    async alle() {
      const snap = await metTijdslimiet(db.collection(platen).get(), 15000, 'Collectie laden duurt te lang');
      return snap.docs.map((d) => ({ ...d.data() }));
    },
    async bewaarVeel(items) {
      for (const p of items) await db.doc(`${platen}/${p.id}`).set(p);
    },
    verwijder: (id) => db.doc(`${platen}/${id}`).delete(),
    async haalKast() {
      const snap = await metTijdslimiet(db.doc(kast).get(), 15000, 'Kast laden duurt te lang');
      return snap.exists ? { ...snap.data() } : null;
    },
    bewaarKast: (k) => db.doc(kast).set(JSON.parse(JSON.stringify(k))),
  };
}

// Als artifact: de database van de artifact. Is die er niet (bv. niet ingelogd),
// dan op het apparaat, met tijdelijk: true zodat de app kan waarschuwen.
export async function kiesOpslag() {
  if (!alsArtifact()) return lokaal;
  const [db, user] = await Promise.all([capaciteit('db'), capaciteit('user')]);
  const id = db && user ? await user.id().catch(() => null) : null;
  return id ? artifactOpslag(db, id) : { ...lokaal, tijdelijk: true };
}

// Vraag de browser de opslag niet zomaar op te ruimen (bv. bij weinig ruimte).
export async function vraagBlijvendeOpslag() {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

// Foto's blijven op het apparaat; lukt dat niet (afgeschermde omgeving), dan alleen in het geheugen.
const geheugen = new Map();

export async function bewaarFoto(foto) {
  geheugen.set(foto.id, foto);
  try {
    await idb.bewaar('fotos', foto);
  } catch {
    // Alleen in het geheugen: na herladen is de uitsnede van de rug weg.
  }
}

export async function haalFoto(id) {
  if (geheugen.has(id)) return geheugen.get(id);
  try {
    return (await idb.haal('fotos', id)) ?? null;
  } catch {
    return null;
  }
}
