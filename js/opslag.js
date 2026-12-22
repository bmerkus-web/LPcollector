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
// Een foto wordt als losse bytes bewaard en niet als Blob: op de iPhone verwijst een
// Blob naar een bestand, en dat kan verdwijnen als de foto opnieuw wordt bewaard of
// als de app op de achtergrond heeft gestaan.
const geheugen = new Map();

// Van foto naar wat er in de database gaat. Zet meteen een Blob terug die in het
// geheugen staat. Gooit een fout als de Blob niet meer te lezen is.
export async function naarRecord(foto) {
  const bytes = await foto.blob.arrayBuffer();
  if (!bytes.byteLength) throw new Error('Foto is leeg');
  const type = foto.blob.type || 'image/jpeg';
  foto.blob = new Blob([bytes], { type });
  const { blob, stuk, ...rest } = foto;
  return { ...rest, bytes, type };
}

// Van de database naar een foto. stuk: het beeld zelf is niet meer te lezen.
export async function vanRecord(record) {
  if (!record) return null;
  const { bytes, type, ...foto } = record;
  if (bytes) return { ...foto, blob: new Blob([bytes], { type }) };
  try {
    await naarRecord(foto);
    return foto;
  } catch {
    return { ...foto, stuk: true };
  }
}

export async function bewaarFoto(foto) {
  geheugen.set(foto.id, foto);
  try {
    await idb.bewaar('fotos', await naarRecord(foto));
  } catch {
    // Alleen in het geheugen: na herladen is de uitsnede van de rug weg.
  }
}

export async function haalFoto(id) {
  if (geheugen.has(id)) return geheugen.get(id);
  try {
    const record = await idb.haal('fotos', id);
    const foto = await vanRecord(record);
    // Een foto van vóór deze wijziging: meteen op de nieuwe manier bewaren.
    if (foto && !foto.stuk && !record.bytes) await bewaarFoto(foto);
    return foto;
  } catch {
    return null;
  }
}
