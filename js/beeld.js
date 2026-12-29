// Beeldbewerking: foto's op de juiste maat brengen voor de herkenning.
import { grijs, vindRuggen, ruggenTussen, ligVerhouding, LIGT_GEDRAAID } from './ruggen.js';
import { vingerafdruk } from './rugbeeld.js';
import { mogelijkeGrenzen } from './opmaat.js';

// Grenzen van het model voor beelden in hoge resolutie.
export const MAX_RAND = 2576;
export const MAX_TEGELS = 4784;

// Afronden zoals de API: een exacte helft gaat naar het even getal.
export function rondEven(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

// De maat waarop het model een beeld verwerkt. Sturen we het beeld al op
// deze maat, dan gelden de coördinaten in het antwoord direct voor onze foto.
export function verwerkteMaat(breedte, hoogte, maxRand = MAX_RAND, maxTegels = MAX_TEGELS) {
  const past = (w, h) =>
    Math.ceil(w / 28) * 28 <= maxRand &&
    Math.ceil(h / 28) * 28 <= maxRand &&
    Math.ceil(w / 28) * Math.ceil(h / 28) <= maxTegels;
  if (past(breedte, hoogte)) return [breedte, hoogte];
  if (hoogte > breedte) {
    const [h, w] = verwerkteMaat(hoogte, breedte, maxRand, maxTegels);
    return [w, h];
  }
  const verhouding = breedte / hoogte;
  let laag = 1;
  let hoog = breedte;
  while (laag + 1 < hoog) {
    const mid = Math.floor((laag + hoog) / 2);
    if (past(mid, Math.max(rondEven(mid / verhouding), 1))) laag = mid;
    else hoog = mid;
  }
  return [laag, Math.max(rondEven(laag / verhouding), 1)];
}

// Tekent een bron (video, bitmap) verkleind op een canvas en geeft een JPEG terug.
export async function naarJpeg(bron, bronBreedte, bronHoogte, kwaliteit = 0.85, maxRand = MAX_RAND) {
  const [w, h] = verwerkteMaat(bronBreedte, bronHoogte, maxRand);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(bron, 0, 0, w, h);
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', kwaliteit));
  const base64 = await blobNaarBase64(blob);
  return { blob, base64, breedte: w, hoogte: h };
}

export function blobNaarBase64(blob) {
  return new Promise((ok, fout) => {
    const lezer = new FileReader();
    lezer.onload = () => ok(String(lezer.result).split(',')[1]);
    lezer.onerror = fout;
    lezer.readAsDataURL(blob);
  });
}

function canvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

async function naarBlob(c, kwaliteit = 0.85) {
  if (c.convertToBlob) return c.convertToBlob({ type: 'image/jpeg', quality: kwaliteit });
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', kwaliteit));
}

// Liggen de ruggen op deze foto (bitmap of canvas)? Dan is hij een kwartslag gedraaid.
export function ligtGedraaid(bron) {
  const schaal = 480 / Math.max(bron.width, bron.height);
  const w = Math.max(1, Math.round(bron.width * schaal));
  const h = Math.max(1, Math.round(bron.height * schaal));
  const c = canvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bron, 0, 0, w, h);
  return ligVerhouding(grijs(g.getImageData(0, 0, w, h).data, w, h), w, h) > LIGT_GEDRAAID;
}

// Een kwartslag draaien; geeft een canvas dat als bron voor naarJpeg kan dienen.
export function draaiKwart(bron, rechtsom) {
  const c = canvas(bron.height, bron.width);
  const g = c.getContext('2d');
  if (rechtsom) {
    g.translate(bron.height, 0);
    g.rotate(Math.PI / 2);
  } else {
    g.translate(0, bron.width);
    g.rotate(-Math.PI / 2);
  }
  g.drawImage(bron, 0, 0);
  return c;
}

// Breedte waarop we naar randen zoeken: scherp genoeg en vlot.
const ZOEK_BREEDTE = 1400;

// Zoekt de ruggen in een foto. Coördinaten in pixels van de foto zelf,
// x geldt op hoogte bereik.midden, helling is pixels opzij per pixel omlaag.
export async function vindRuggenInFoto(bron) {
  const bitmap = bron instanceof Blob ? await createImageBitmap(bron) : bron;
  const w = Math.min(ZOEK_BREEDTE, bitmap.width);
  const h = Math.round((bitmap.height * w) / bitmap.width);
  const c = canvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0, w, h);
  const r = vindRuggen(grijs(g.getImageData(0, 0, w, h).data, w, h), w, h);
  const f = bitmap.width / w;
  return {
    bereik: { boven: Math.round(r.boven * f), onder: Math.round(r.onder * f), midden: Math.round(r.midden * f) },
    ruggen: ruggenTussen(r.randen).map((s) => ({ ...s, x_links: Math.round(s.x_links * f), x_rechts: Math.round(s.x_rechts * f) })),
  };
}

// Alle plekken waar tussen twee ruggen een grens kan vallen, in pixels van de foto.
export async function grenzenInFoto(blob) {
  const bitmap = await createImageBitmap(blob);
  const w = Math.min(ZOEK_BREEDTE, bitmap.width);
  const h = Math.round((bitmap.height * w) / bitmap.width);
  const f = bitmap.width / w;
  const c = canvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  const r = vindRuggen(grijs(g.getImageData(0, 0, w, h).data, w, h), w, h);
  return mogelijkeGrenzen(r).map((q) => ({ ...q, x: Math.round(q.x * f) }));
}

// Van elke rug een vingerafdruk (zie rugbeeld.js), of null als dat niet lukt.
export async function rugBeelden(blob, ruggen, bereik) {
  if (!bereik) return ruggen.map(() => null);
  const bitmap = await createImageBitmap(blob);
  const w = Math.min(2016, bitmap.width);
  const f = w / bitmap.width;
  const h = Math.round(bitmap.height * f);
  const c = canvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  const beeld = grijs(g.getImageData(0, 0, w, h).data, w, h);
  const b = { boven: bereik.boven * f, onder: bereik.onder * f, midden: bereik.midden * f };
  return ruggen.map((r) => vingerafdruk(beeld, w, h, { ...r, x_links: r.x_links * f, x_rechts: r.x_rechts * f }, b));
}

// Eén blad met alle stroken onder elkaar: elke rug rechtgezet en een kwartslag
// gedraaid (bovenkant links), met het nummer ervoor. Zo leest het model elke rug
// apart en hoort elk antwoord bij een bekende plek op de foto.
export async function rugStroken(bron, ruggen, bereik, maxRand = MAX_RAND) {
  const bitmap = bron instanceof Blob ? await createImageBitmap(bron) : bron;
  const lengte = bereik.onder - bereik.boven;
  const rand = 3;
  const nummer = 56;
  const tussen = 6;
  const hoogtes = ruggen.map((r) => r.x_rechts - r.x_links + 2 * rand);
  // Zo weinig mogelijk kolommen, en zo nodig kleiner, tot het blad past.
  let schaal = 1;
  let indeling = null;
  for (let poging = 0; poging < 12 && !indeling; poging++) {
    for (let kol = 1; kol <= 4 && !indeling; kol++) {
      const perKol = Math.ceil(ruggen.length / kol);
      let hoogste = 0;
      for (let k = 0; k < kol; k++) {
        const deel = hoogtes.slice(k * perKol, (k + 1) * perKol);
        hoogste = Math.max(hoogste, deel.reduce((a, b) => a + b * schaal + tussen, 0));
      }
      const breed = kol * (nummer + lengte * schaal) + (kol - 1) * 16;
      const past = breed <= maxRand && hoogste <= maxRand && Math.ceil(breed / 28) * Math.ceil(hoogste / 28) <= MAX_TEGELS;
      if (past) indeling = { kol, perKol, breed: Math.ceil(breed), hoog: Math.ceil(hoogste) };
    }
    if (!indeling) schaal *= 0.85;
  }
  const blad = canvas(indeling.breed, indeling.hoog);
  const g = blad.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, indeling.breed, indeling.hoog);
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  let y = 0;
  ruggen.forEach((r, i) => {
    const kol = Math.floor(i / indeling.perKol);
    if (i % indeling.perKol === 0) y = 0;
    const x0 = kol * (nummer + lengte * schaal + 16);
    const rij = hoogtes[i] * schaal;
    const helling = (r.helling_links + r.helling_rechts) / 2;
    g.save();
    // Rechtzetten en draaien: de rug komt horizontaal te liggen, bovenkant links.
    g.translate(x0 + nummer, y + rij);
    g.scale(schaal, schaal);
    g.rotate(-Math.PI / 2);
    g.beginPath();
    g.rect(0, 0, hoogtes[i], lengte);
    g.clip();
    // Voor een punt (u, v) in de strook: foto-x = links + u + helling * (v + boven - midden).
    // Dat is de inverse van deze matrix; drawImage tekent in fotocoördinaten.
    const links = r.x_links - rand;
    const m = new DOMMatrix([1, 0, helling, 1, links + helling * (bereik.boven - bereik.midden), bereik.boven]).inverse();
    g.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    g.drawImage(bitmap, 0, 0);
    g.restore();
    g.fillStyle = i % 2 ? '#e8e8e8' : '#d0d0d0';
    g.fillRect(x0, y, nummer - 4, rij);
    g.fillStyle = '#000';
    g.font = `bold ${Math.max(12, Math.min(26, rij * 0.9))}px sans-serif`;
    g.fillText(String(i + 1), x0 + (nummer - 4) / 2, y + rij / 2);
    y += rij + tussen;
  });
  const blob = await naarBlob(blad, 0.9);
  return { blob, base64: await blobNaarBase64(blob), breedte: indeling.breed, hoogte: indeling.hoog };
}

// Alles wat de herkenning per strook nodig heeft, of null als de foto
// te weinig ruggen liet zien (dan zoekt het model zelf).
export async function voorbereidStroken(beeld) {
  try {
    const bitmap = await createImageBitmap(beeld.blob);
    const { ruggen, bereik } = await vindRuggenInFoto(bitmap);
    if (ruggen.length < 3) return null;
    const blad = await rugStroken(bitmap, ruggen, bereik);
    // De hele foto gaat kleiner mee, alleen voor de samenhang.
    const overzicht = await naarJpeg(bitmap, bitmap.width, bitmap.height, 0.8, 1568);
    bitmap.close?.();
    return { ruggen, bereik, blad, overzicht };
  } catch {
    return null;
  }
}
