// Beeldbewerking: foto's op de juiste maat brengen voor de herkenning.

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
export async function naarJpeg(bron, bronBreedte, bronHoogte, kwaliteit = 0.85) {
  const [w, h] = verwerkteMaat(bronBreedte, bronHoogte);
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

// Uitsnede rond één rug, met wat ruimte links en rechts, als data-URL.
// ruimte: hoeveel van de fotohoogte er minstens aan elke kant bij komt.
export async function rugUitsnede(bron, box, fotoBreedte, fotoHoogte, maxHoogte = 360, ruimte = 0.25) {
  const bitmap = bron instanceof Blob ? await createImageBitmap(bron) : bron;
  const rugBreedte = Math.max(box.x_rechts - box.x_links, 8);
  // Genoeg ruimte rondom, ook bij smalle ruggen.
  const marge = Math.max(rugBreedte * 3, fotoHoogte * ruimte);
  const x0 = Math.max(0, box.x_links - marge);
  const x1 = Math.min(fotoBreedte, box.x_rechts + marge);
  const schaal = Math.min(1, maxHoogte / fotoHoogte);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((x1 - x0) * schaal);
  canvas.height = Math.round(fotoHoogte * schaal);
  canvas.getContext('2d').drawImage(bitmap, x0, 0, x1 - x0, fotoHoogte, 0, 0, canvas.width, canvas.height);
  return {
    url: canvas.toDataURL('image/jpeg', 0.8),
    // In procenten van de uitsnede, zodat het klopt hoe groot het beeld ook getoond wordt.
    markeer: { links: ((box.x_links - x0) / (x1 - x0)) * 100, breedte: (rugBreedte / (x1 - x0)) * 100 },
  };
}
