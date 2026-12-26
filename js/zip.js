// Bestanden uit een zip lezen in de browser, zonder bibliotheek.
// Alleen wat nodig is voor een Spotify-export: gewone en ingepakte (deflate) bestanden.

const EIND = 0x06054b50;
const MAP = 0x02014b50;

// De bestanden in de zip waarvoor wil(naam) waar is, elk met tekst(): de inhoud.
export async function leesZip(blob, wil = () => true) {
  const staart = new DataView(await blob.slice(Math.max(0, blob.size - 65557)).arrayBuffer());
  let e = -1;
  for (let i = staart.byteLength - 22; i >= 0; i--) {
    if (staart.getUint32(i, true) === EIND) {
      e = i;
      break;
    }
  }
  if (e < 0) throw new Error('Geen zip-bestand');
  const aantal = staart.getUint16(e + 10, true);
  const grootte = staart.getUint32(e + 12, true);
  const begin = staart.getUint32(e + 16, true);
  const map = new DataView(await blob.slice(begin, begin + grootte).arrayBuffer());
  const namen = new TextDecoder();
  const uit = [];
  let o = 0;
  for (let k = 0; k < aantal; k++) {
    if (map.getUint32(o, true) !== MAP) throw new Error('Zip is beschadigd');
    const methode = map.getUint16(o + 10, true);
    const gepakt = map.getUint32(o + 20, true);
    const lengte = map.getUint16(o + 28, true);
    const extra = map.getUint16(o + 30, true);
    const notitie = map.getUint16(o + 32, true);
    const kop = map.getUint32(o + 42, true);
    const naam = namen.decode(new Uint8Array(map.buffer, map.byteOffset + o + 46, lengte));
    o += 46 + lengte + extra + notitie;
    if (naam.endsWith('/') || !wil(naam)) continue;
    uit.push({ naam, tekst: () => pakUit(blob, { methode, gepakt, kop }) });
  }
  return uit;
}

async function pakUit(blob, { methode, gepakt, kop }) {
  const lokaal = new DataView(await blob.slice(kop, kop + 30).arrayBuffer());
  const start = kop + 30 + lokaal.getUint16(26, true) + lokaal.getUint16(28, true);
  const data = blob.slice(start, start + gepakt);
  if (methode === 0) return data.text();
  if (methode !== 8) throw new Error('Onbekende inpakmethode in zip');
  return new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}
