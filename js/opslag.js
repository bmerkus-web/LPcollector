// Waar de platen bewaard worden: als artifact in de database van de artifact
// (privé per persoon), anders in IndexedDB op het apparaat.
import * as idb from './db.js';
import { alsArtifact, capaciteit } from './omgeving.js';

const lokaal = {
  soort: 'lokaal',
  alle: () => idb.alle('platen'),
  bewaarVeel: (items) => idb.bewaarVeel('platen', items),
  verwijder: (id) => idb.verwijder('platen', id),
};

function metTijdslimiet(belofte, ms, melding) {
  let timer;
  const grens = new Promise((_, fout) => { timer = setTimeout(() => fout(new Error(melding)), ms); });
  return Promise.race([belofte, grens]).finally(() => clearTimeout(timer));
}

// Een opslag in de artifact-database, op het privépad van deze persoon.
export function artifactOpslag(db, gebruikerId) {
  const pad = `data/users/${gebruikerId}/platen`;
  return {
    soort: 'claude',
    async alle() {
      const snap = await metTijdslimiet(db.collection(pad).get(), 10000, 'Collectie laden duurt te lang');
      return snap.docs.map((d) => ({ ...d.data() }));
    },
    async bewaarVeel(items) {
      for (const p of items) await db.doc(`${pad}/${p.id}`).set(p);
    },
    verwijder: (id) => db.doc(`${pad}/${id}`).delete(),
  };
}

export async function kiesOpslag() {
  if (!alsArtifact()) return lokaal;
  const [db, user] = await Promise.all([capaciteit('db'), capaciteit('user')]);
  const id = db && user ? await user.id().catch(() => null) : null;
  return id ? artifactOpslag(db, id) : lokaal;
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
