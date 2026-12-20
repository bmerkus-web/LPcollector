// Opslag op de telefoon: platen en foto's in IndexedDB.

const NAAM = 'lpcollector';
let dbBelofte = null;

function open() {
  if (!dbBelofte) {
    dbBelofte = new Promise((ok, fout) => {
      const verzoek = indexedDB.open(NAAM, 1);
      verzoek.onupgradeneeded = () => {
        const db = verzoek.result;
        db.createObjectStore('platen', { keyPath: 'id' });
        db.createObjectStore('fotos', { keyPath: 'id' });
      };
      verzoek.onsuccess = () => ok(verzoek.result);
      verzoek.onerror = () => fout(verzoek.error);
    });
  }
  return dbBelofte;
}

async function transactie(winkel, modus, werk) {
  const db = await open();
  return new Promise((ok, fout) => {
    const tx = db.transaction(winkel, modus);
    const uitkomst = werk(tx.objectStore(winkel));
    tx.oncomplete = () => ok(uitkomst?.result);
    tx.onerror = () => fout(tx.error);
  });
}

export const alle = (winkel) => transactie(winkel, 'readonly', (s) => s.getAll());
export const haal = (winkel, id) => transactie(winkel, 'readonly', (s) => s.get(id));
export const bewaar = (winkel, item) => transactie(winkel, 'readwrite', (s) => s.put(item));
export const verwijder = (winkel, id) => transactie(winkel, 'readwrite', (s) => s.delete(id));

export function bewaarVeel(winkel, items) {
  return transactie(winkel, 'readwrite', (s) => {
    for (const item of items) s.put(item);
  });
}

export function nieuwId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
