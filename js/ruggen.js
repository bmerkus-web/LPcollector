// Randen tussen de ruggen vinden in de foto zelf, zonder model.
// Platen staan vaak scheef; daarom zoeken we per stuk van de foto de helling
// waarbij de randen het scherpst zijn, en tellen we langs die schuine lijnen op.
// Alles hier werkt op een grijswaardenbeeld (Float32Array) en is zo te testen.

// Van RGBA-pixels naar grijswaarden.
export function grijs(rgba, breedte, hoogte) {
  const uit = new Float32Array(breedte * hoogte);
  for (let i = 0, j = 0; i < uit.length; i++, j += 4) {
    uit[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
  }
  return uit;
}

// Horizontale gradiënt: verticale randen lichten op, liggende randen niet.
export function verticaleRanden(beeld, breedte, hoogte) {
  const uit = new Float32Array(breedte * hoogte);
  for (let y = 1; y < hoogte - 1; y++) {
    const r = y * breedte;
    for (let x = 1; x < breedte - 1; x++) {
      const i = r + x;
      const gx = beeld[i + 1] - beeld[i - 1];
      const gy = beeld[i + breedte] - beeld[i - breedte];
      const ax = Math.abs(gx);
      // Alleen randen die vooral verticaal lopen tellen mee.
      uit[i] = ax > Math.abs(gy) * 1.5 ? ax : 0;
    }
  }
  return uit;
}

// Welke rijen bij de ruggen horen: daar zitten de meeste verticale randen.
export function rijBereik(randen, breedte, hoogte) {
  const rij = new Float32Array(hoogte);
  for (let y = 0; y < hoogte; y++) {
    let som = 0;
    const r = y * breedte;
    for (let x = 0; x < breedte; x++) som += randen[r + x];
    rij[y] = som;
  }
  const glad = vervaag(rij, Math.max(2, Math.round(hoogte / 60)));
  let max = 0;
  let piek = 0;
  for (let y = 0; y < hoogte; y++) if (glad[y] > max) { max = glad[y]; piek = y; }
  const grens = max * 0.45;
  let boven = piek;
  let onder = piek;
  while (boven > 0 && glad[boven - 1] >= grens) boven--;
  while (onder < hoogte - 1 && glad[onder + 1] >= grens) onder++;
  return { boven, onder };
}

// Gauss-achtig vervagen van een profiel (drie keer een kastje).
export function vervaag(profiel, straal) {
  let a = Float32Array.from(profiel);
  for (let k = 0; k < 3; k++) {
    const b = new Float32Array(a.length);
    let som = 0;
    let n = 0;
    for (let i = -straal; i < a.length; i++) {
      const erin = i + straal;
      const eruit = i - straal - 1;
      if (erin < a.length) { som += a[erin]; n++; }
      if (eruit >= 0) { som -= a[eruit]; n--; }
      if (i >= 0) b[i] = som / n;
    }
    a = b;
  }
  return a;
}

// Profielen langs schuine lijnen: voor helling s (pixels opzij per pixel omhoog)
// telt kolom x de randen op langs x + s * (y - midden).
export function schuineProfielen(randen, breedte, hoogte, boven, onder, hellingen) {
  const midden = (boven + onder) / 2;
  // Elke tweede rij is genoeg en scheelt de helft van het werk.
  return hellingen.map((s) => {
    const p = new Float32Array(breedte);
    for (let y = boven; y <= onder; y += 2) {
      const verschuif = Math.round(s * (y - midden));
      const r = y * breedte;
      const x0 = Math.max(0, -verschuif);
      const x1 = Math.min(breedte, breedte - verschuif);
      for (let x = x0; x < x1; x++) p[x] += randen[r + x + verschuif];
    }
    return p;
  });
}

export const HELLINGEN = Array.from({ length: 31 }, (_, i) => -0.45 + i * 0.03);

// Per stuk van de foto de helling waarbij het profiel het scherpst is.
export function hellingPerKolom(profielen, hellingen, breedte, venster) {
  const stukken = Math.max(1, Math.round(breedte / venster));
  const perStuk = [];
  for (let k = 0; k < stukken; k++) {
    const x0 = Math.floor((k * breedte) / stukken);
    const x1 = Math.floor(((k + 1) * breedte) / stukken);
    let beste = 0;
    let besteWaarde = -1;
    profielen.forEach((p, h) => {
      let som = 0;
      for (let x = x0; x < x1; x++) som += p[x] * p[x];
      if (som > besteWaarde) { besteWaarde = som; beste = h; }
    });
    perStuk.push(hellingen[beste]);
  }
  // Naburige stukken lijken op elkaar: mediaan van drie tegen uitschieters.
  const glad = perStuk.map((s, k) => {
    const buren = [perStuk[k - 1] ?? s, s, perStuk[k + 1] ?? s].sort((a, b) => a - b);
    return buren[1];
  });
  const perKolom = new Float32Array(breedte);
  for (let x = 0; x < breedte; x++) {
    // Tussen de middens van de stukken in lineair overlopen.
    const pos = (x / breedte) * stukken - 0.5;
    const k = Math.max(0, Math.min(stukken - 1, Math.floor(pos)));
    const t = Math.max(0, Math.min(1, pos - k));
    const volgende = glad[Math.min(stukken - 1, k + 1)];
    perKolom[x] = glad[k] * (1 - t) + volgende * t;
  }
  return perKolom;
}

// Pieken in een profiel: lokale maxima die boven hun omgeving uitsteken,
// minstens minAfstand uit elkaar (de hoogste wint).
export function vindPieken(profiel, minAfstand, drempel = 1.15) {
  const n = profiel.length;
  const omgeving = Math.max(minAfstand * 4, 20);
  const kandidaten = [];
  for (let x = 1; x < n - 1; x++) {
    if (profiel[x] < profiel[x - 1] || profiel[x] < profiel[x + 1]) continue;
    const a = Math.max(0, x - omgeving);
    const b = Math.min(n, x + omgeving);
    const stuk = Array.from(profiel.subarray(a, b)).sort((p, q) => p - q);
    const mediaan = stuk[stuk.length >> 1];
    if (profiel[x] > mediaan * drempel && profiel[x] > 0) kandidaten.push(x);
  }
  kandidaten.sort((p, q) => profiel[q] - profiel[p]);
  const gekozen = [];
  for (const x of kandidaten) {
    if (gekozen.every((g) => Math.abs(g - x) >= minAfstand)) gekozen.push(x);
  }
  return gekozen.sort((p, q) => p - q);
}

// Het hele recept. Geeft de randen ({x, helling}, x gemeten op de middelste rij)
// en het rijbereik van de ruggen, in pixels van dit beeld.
export function vindRuggen(beeld, breedte, hoogte, opties = {}) {
  const randen = verticaleRanden(beeld, breedte, hoogte);
  const bereik = opties.bereik ?? rijBereik(randen, breedte, hoogte);
  // Alleen het middelste stuk: daar lopen de ruggen het rechtst.
  const band = (bereik.onder - bereik.boven) * (opties.band ?? 0.4);
  const boven = Math.round((bereik.boven + bereik.onder - band) / 2);
  const onder = Math.round((bereik.boven + bereik.onder + band) / 2);
  const hellingen = opties.hellingen ?? HELLINGEN;
  const profielen = schuineProfielen(randen, breedte, hoogte, boven, onder, hellingen);
  const helling = hellingPerKolom(profielen, hellingen, breedte, opties.venster ?? Math.round(breedte / 12));
  // Per kolom het profiel bij de helling van die kolom.
  const profiel = new Float32Array(breedte);
  for (let x = 0; x < breedte; x++) {
    let h = 0;
    let verschil = Infinity;
    hellingen.forEach((s, i) => {
      const d = Math.abs(s - helling[x]);
      if (d < verschil) { verschil = d; h = i; }
    });
    profiel[x] = profielen[h][x];
  }
  const minAfstand = opties.minAfstand ?? Math.max(4, Math.round(breedte / 220));
  const glad = vervaag(profiel, 1);
  const pieken = vindPieken(glad, minAfstand, opties.drempel);
  // De randen van de foto tellen ook als rand: anders valt de buitenste rug weg.
  // Is die rug maar half te zien, dan zegt het model "geen_plaat".
  if (!pieken.length || pieken[0] >= minAfstand) pieken.unshift(0);
  if (pieken[pieken.length - 1] <= breedte - 1 - minAfstand) pieken.push(breedte - 1);
  return {
    boven: bereik.boven,
    onder: bereik.onder,
    midden: (boven + onder) / 2,
    randen: pieken.map((x) => ({ x, helling: helling[x] })),
    profiel: glad,
    hellingen: helling,
  };
}

// Van randen naar ruggen: alles tussen twee randen. Te brede gaten (meer dan
// twee keer de gewone rugbreedte) houden we, die zijn voor het model om te splitsen.
export function ruggenTussen(randen) {
  const uit = [];
  for (let i = 0; i + 1 < randen.length; i++) {
    const a = randen[i];
    const b = randen[i + 1];
    uit.push({ x_links: a.x, x_rechts: b.x, helling_links: a.helling, helling_rechts: b.helling });
  }
  return uit;
}

// Waar een schuine rand op hoogte y staat.
export function xOpHoogte(rand, y, midden) {
  return rand.x + rand.helling * (y - midden);
}

// Wat het model per strook kan zeggen.
export const SOORTEN = ['plaat', 'deel_van_vorige', 'geen_plaat'];

// Voegt de antwoorden per genummerde strook samen tot ruggen.
// - "deel_van_vorige" plakt de strook aan de rug ervoor (de detectie zag een
//   rand die er niet is); ook twee buren met dezelfde artiest en titel worden één.
// - "geen_plaat" valt weg.
// - Meerdere antwoorden met hetzelfde nummer: die strook bevat meer ruggen
//   (de detectie miste een rand); we verdelen de strook gelijk, van links naar rechts.
// - Een strook zonder antwoord tellen we als onleesbare plaat: liever een lege
//   kaft dan een gemiste plaat.
export function voegSamen(stroken, antwoorden) {
  const perNr = new Map();
  for (const a of antwoorden) {
    const nr = Number(a.nr);
    if (!perNr.has(nr)) perNr.set(nr, []);
    perNr.get(nr).push(a);
  }
  const uit = [];
  stroken.forEach((s, i) => {
    const lijst = perNr.get(i + 1) ?? [LEEG];
    const platen = lijst.filter((a) => a.soort !== 'geen_plaat');
    if (!platen.length) return;
    const stap = (s.x_rechts - s.x_links) / platen.length;
    platen.forEach((a, k) => {
      const deel = {
        x_links: Math.round(s.x_links + k * stap),
        x_rechts: k === platen.length - 1 ? s.x_rechts : Math.round(s.x_links + (k + 1) * stap),
        helling_links: s.helling_links + ((s.helling_rechts - s.helling_links) * k) / platen.length,
        helling_rechts: s.helling_links + ((s.helling_rechts - s.helling_links) * (k + 1)) / platen.length,
      };
      const vorige = uit[uit.length - 1];
      const sluitAan = vorige && vorige.x_rechts === deel.x_links;
      if (sluitAan && (a.soort === 'deel_van_vorige' || zelfdePlaat(vorige, a))) {
        plakAan(vorige, deel, a);
        return;
      }
      const { nr, soort, ...lezing } = a;
      uit.push({ ...lezing, ...deel });
    });
  });
  return uit;
}

const LEEG = { soort: 'plaat', tekst: '', artiest: '', titel: '', catalogusnummer: '', label: '', jaar: '', genre: '', leesbaarheid: 'onleesbaar' };

function zelfdePlaat(p, a) {
  const n = (t) => String(t ?? '').trim().toLowerCase();
  return n(a.titel) !== '' && n(a.titel) === n(p.titel) && n(a.artiest) === n(p.artiest);
}

function plakAan(vorige, deel, a) {
  vorige.x_rechts = deel.x_rechts;
  vorige.helling_rechts = deel.helling_rechts;
  // Velden die de vorige strook leeg liet, vullen we aan.
  for (const veld of ['artiest', 'titel', 'catalogusnummer', 'label', 'jaar', 'genre']) {
    if (!vorige[veld] && a[veld]) vorige[veld] = a[veld];
  }
  if (a.tekst && a.tekst !== vorige.tekst) vorige.tekst = [vorige.tekst, a.tekst].filter(Boolean).join(' ');
  if (rangLeesbaar(a.leesbaarheid) < rangLeesbaar(vorige.leesbaarheid)) vorige.leesbaarheid = a.leesbaarheid;
}

function rangLeesbaar(l) {
  return { goed: 0, matig: 1, onleesbaar: 2 }[l] ?? 2;
}

// Liggen de ruggen? De kracht van liggende randen gedeeld door die van staande.
// Bij een gewone foto van ruggen is dat ruim onder 1; ruim erboven betekent dat de
// foto een kwartslag gedraaid is (een telefoon die plat naar beneden wijst, gokt
// de stand van de foto vaak verkeerd).
export const LIGT_GEDRAAID = 1.5;

export function ligVerhouding(beeld, breedte, hoogte) {
  let staand = 0;
  let liggend = 0;
  for (let y = 1; y < hoogte - 1; y++) {
    const r = y * breedte;
    for (let x = 1; x < breedte - 1; x++) {
      const i = r + x;
      const ax = Math.abs(beeld[i + 1] - beeld[i - 1]);
      const ay = Math.abs(beeld[i + breedte] - beeld[i - breedte]);
      if (ax > ay * 1.5) staand += ax;
      else if (ay > ax * 1.5) liggend += ay;
    }
  }
  return liggend / Math.max(staand, 1e-6);
}
