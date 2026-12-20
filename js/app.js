// De interface: kast met zoeken, een vak met kaften om doorheen te bladeren, instellingen.
import * as db from './db.js';
import { kiesOpslag, bewaarFoto, haalFoto } from './opslag.js';
import { alsArtifact } from './omgeving.js';
import { naarJpeg, rugUitsnede } from './beeld.js';
import { leesRuggen, leesHoes } from './herkenning.js';
import { Discogs, naarPlaat } from './discogs.js';
import { verwerkRuggen, identificeer, kies, teSynchroniseren } from './scan.js';
import { STANDAARD_KAST, vakNaam, vakId, alleVakken, platenInVak, volgendePositie, plekInVak, verschuif } from './kast.js';
import { zoek, facetten } from './zoeken.js';
import { rangschik } from './match.js';
import { telling, kaftenInVak, kaftKleur } from './kaft.js';

const $ = (s, el = document) => el.querySelector(s);
const maak = (tag, klasse, tekst) => {
  const el = document.createElement(tag);
  if (klasse) el.className = klasse;
  if (tekst != null) el.textContent = tekst;
  return el;
};
const icoon = (naam) => `<svg><use href="#i-${naam}"/></svg>`;

// ---------- Instellingen ----------
const opslag = {
  get claude() { return localStorage.getItem('lp.claude') ?? ''; },
  set claude(v) { localStorage.setItem('lp.claude', v.trim()); },
  get discogs() { return localStorage.getItem('lp.discogs') ?? ''; },
  set discogs(v) { localStorage.setItem('lp.discogs', v.trim()); },
  get auto() { return localStorage.getItem('lp.auto') !== '0'; },
  set auto(v) { localStorage.setItem('lp.auto', v ? '1' : '0'); },
  get niveau() { return localStorage.getItem('lp.niveau') ?? 'gebalanceerd'; },
  set niveau(v) { localStorage.setItem('lp.niveau', v); },
  get kast() { return { ...STANDAARD_KAST, ...JSON.parse(localStorage.getItem('lp.kast') ?? '{}') }; },
  set kast(v) { localStorage.setItem('lp.kast', JSON.stringify(v)); },
};

const staat = {
  platen: [],
  perId: new Map(),
  zoek: { tekst: '', genre: '', decennium: null },
  fotoUrls: new Map(),
  // Het open vak, of alleen de niet herkende kaften getoond worden, en welke kaft vooraan staat.
  vak: null,
  alleenOpen: false,
  behoud: new Set(),
  huidig: null,
  // Per vak de foto die nog herkend wordt.
  bezig: new Map(),
  hoesVoor: null,
  uitsneden: new Map(),
};

// Als artifact staan de platen in de artifact-database; dat is pas na het laden bekend.
const opslagBron = kiesOpslag();

let discogsClient = null;
function discogs() {
  if (alsArtifact() || !opslag.discogs) return null;
  if (!discogsClient || discogsClient.token !== opslag.discogs) discogsClient = new Discogs(opslag.discogs);
  return discogsClient;
}

// ---------- Geluid en trilling ----------
let audio = null;
function toon(frequenties, duur = 0.09) {
  try {
    audio ??= new AudioContext();
    let t = audio.currentTime;
    for (const f of frequenties) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duur);
      osc.connect(gain).connect(audio.destination);
      osc.start(t);
      osc.stop(t + duur);
      t += duur * 0.9;
    }
  } catch {
    // Geen geluid beschikbaar: niet erg.
  }
}
const geluid = {
  klik: () => { toon([1400], 0.04); navigator.vibrate?.(30); },
  goed: () => toon([660, 880]),
  twijfel: () => { toon([520, 390]); navigator.vibrate?.([40, 60, 40]); },
};

// Eigen bevestigvenster: confirm() werkt niet in een artifact.
function bevestig(tekst) {
  const dlg = $('#bevestigDialoog');
  $('p', dlg).textContent = tekst;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((ok) => {
    dlg.onclose = () => ok(dlg.returnValue === 'ja');
  });
}

function meld(tekst, goed = false) {
  const el = $('#melding');
  el.textContent = tekst;
  el.className = goed ? 'goed' : '';
  el.hidden = false;
  clearTimeout(meld.timer);
  meld.timer = setTimeout(() => { el.hidden = true; }, 4000);
}

// ---------- Opslag van platen ----------
function neemOp(lijst) {
  for (const p of lijst) {
    if (!staat.perId.has(p.id)) staat.platen.push(p);
    staat.perId.set(p.id, p);
  }
}

async function bewaarPlaten(lijst) {
  neemOp(lijst);
  const schoon = lijst.map((p) => JSON.parse(JSON.stringify(p)));
  try {
    await (await opslagBron).bewaarVeel(schoon);
  } catch (e) {
    meld(e.message ?? 'Opslaan mislukt');
  }
  verversOverzicht();
}

async function verwijderPlaten(lijst) {
  const weg = new Set(lijst.map((p) => p.id));
  staat.platen = staat.platen.filter((x) => !weg.has(x.id));
  const bron = await opslagBron;
  for (const p of lijst) {
    staat.perId.delete(p.id);
    await bron.verwijder(p.id).catch((e) => meld(e.message ?? 'Verwijderen mislukt'));
    if (p.discogsDoorApp && p.discogsInstanceId && discogs()) {
      discogs().verwijder(p.discogsId, p.discogsInstanceId).catch((e) => meld(e.message));
    }
  }
  verversOverzicht();
}

async function fotoUrl(fotoId) {
  if (!fotoId) return null;
  if (!staat.fotoUrls.has(fotoId)) {
    const foto = await haalFoto(fotoId);
    if (!foto) return null;
    staat.fotoUrls.set(fotoId, URL.createObjectURL(foto.blob));
  }
  return staat.fotoUrls.get(fotoId);
}

// ---------- Discogs-synchronisatie ----------
let syncBezig = false;
async function synchroniseer(handmatig = false) {
  const d = discogs();
  if (!d || syncBezig || (!opslag.auto && !handmatig)) return;
  syncBezig = true;
  try {
    for (const p of teSynchroniseren(staat.platen)) {
      try {
        const r = await d.voegToe(p.discogsId);
        p.discogsInstanceId = r.instanceId;
        p.discogsDoorApp = r.nieuw;
        delete p.discogsFout;
      } catch (e) {
        p.discogsFout = e.message;
        meld(e.message);
        if (/token/i.test(e.message)) break;
      }
      await bewaarPlaten([p]);
    }
  } finally {
    syncBezig = false;
    verversSyncTeller();
  }
}

function verversSyncTeller() {
  const n = teSynchroniseren(staat.platen).length;
  const el = $('#syncTeller');
  el.hidden = n === 0 || !opslag.discogs;
  el.textContent = n;
}

// ---------- Schermen ----------
const actief = (naam) => $(`#${naam}`).classList.contains('actief');

function toonScherm(naam) {
  document.querySelectorAll('.scherm').forEach((s) => s.classList.toggle('actief', s.id === naam));
  $('#naarInstellingen').setAttribute('aria-pressed', String(naam === 'instellingen'));
  window.scrollTo(0, 0);
  if (naam === 'kast') renderKastScherm();
  if (naam === 'instellingen') renderInstellingen();
}

function verversOverzicht() {
  verversSyncTeller();
  if (actief('kast')) renderKastScherm();
  if (actief('vak')) renderVak();
  if (actief('instellingen')) renderStatistiek();
}

// ---------- Foto van een vak ----------
let keten = Promise.resolve();

async function fotoGekozen(bestand, vak) {
  if (!bestand) return;
  geluid.klik();
  const bmp = await createImageBitmap(bestand);
  const jpeg = await naarJpeg(bmp, bmp.width, bmp.height);
  bmp.close?.();
  return verwerkRugFoto(jpeg, vak);
}

async function verwerkRugFoto(jpeg, vak) {
  const foto = { id: db.nieuwId(), soort: 'ruggen', vakId: vak, blob: jpeg.blob, breedte: jpeg.breedte, hoogte: jpeg.hoogte, datum: Date.now(), ruggen: [] };
  await bewaarFoto(foto);
  staat.fotoUrls.set(foto.id, URL.createObjectURL(jpeg.blob));
  staat.bezig.set(vak, foto.id);
  verversOverzicht();
  // De herkenning start meteen; het inpassen in het vak gaat op volgorde.
  const lezing = leesRuggen(opslag.claude, jpeg, opslag.niveau);
  lezing.catch(() => {});
  keten = keten.then(async () => {
    try {
      const ruggen = await lezing;
      let eerste = true;
      const { nieuwe } = await verwerkRuggen({
        foto,
        ruggen,
        vakId: vak,
        platen: staat.platen,
        discogs: discogs(),
        nieuwId: db.nieuwId,
        bijVoortgang: (lijst) => {
          neemOp(lijst);
          // Zodra de ruggen bekend zijn: meteen naar de eerste nieuwe kaft.
          if (eerste) {
            eerste = false;
            staat.bezig.delete(vak);
            if (staat.vak === vak && lijst.length) {
              staat.alleenOpen = false;
              staat.huidig = lijst[0].id;
            }
          }
          verversOverzicht();
        },
      });
      staat.bezig.delete(vak);
      await bewaarFoto(foto);
      await bewaarPlaten(nieuwe);
      if (!nieuwe.length) meld('Geen nieuwe platen op deze foto');
      else if (nieuwe.some((p) => p.status !== 'herkend')) geluid.twijfel();
      else geluid.goed();
      synchroniseer();
    } catch (e) {
      staat.bezig.delete(vak);
      verversOverzicht();
      meld(e.message ?? String(e));
    }
  });
  return keten;
}

// ---------- Hoes van één plaat ----------
async function verwerkHoes(jpeg, plaatId) {
  const plaat = staat.perId.get(plaatId);
  if (!plaat) return;
  const foto = { id: db.nieuwId(), soort: 'hoes', vakId: plaat.vakId, blob: jpeg.blob, breedte: jpeg.breedte, hoogte: jpeg.hoogte, datum: Date.now() };
  await bewaarFoto(foto);
  staat.fotoUrls.set(foto.id, URL.createObjectURL(jpeg.blob));
  plaat.hoesFotoId = foto.id;
  plaat.status = 'bezig';
  await bewaarPlaten([plaat]);
  try {
    const gelezen = await leesHoes(opslag.claude, jpeg, opslag.niveau);
    const vorigeId = plaat.discogsId;
    const vorigeInstance = plaat.discogsInstanceId;
    await identificeer(plaat, { ...gelezen, tekst: `${gelezen.artiest} ${gelezen.titel}`, leesbaarheid: gelezen.zekerheid === 'laag' ? 'matig' : 'goed' }, discogs());
    if (plaat.discogsId !== vorigeId) ruimOudOp(plaat, vorigeId, vorigeInstance);
    if (plaat.status === 'herkend') geluid.goed();
    else geluid.twijfel();
  } catch (e) {
    plaat.status = plaat.discogsId ? 'twijfel' : 'onbekend';
    meld(e.message ?? String(e));
  }
  await bewaarPlaten([plaat]);
  if ($('#plaatDialoog').open) openPlaat(plaat);
  synchroniseer();
}

function vraagHoes(plaat) {
  staat.hoesVoor = plaat.id;
  $('#hoesInvoer').click();
}

// Stond er al een (verkeerde) release in Discogs die de app had toegevoegd, haal die weg.
function ruimOudOp(plaat, vorigeId, vorigeInstance) {
  if (vorigeInstance && plaat.discogsDoorApp && discogs()) {
    discogs().verwijder(vorigeId, vorigeInstance).catch((e) => meld(e.message));
  }
  plaat.discogsInstanceId = null;
  plaat.discogsDoorApp = false;
}

// ---------- Het vak: kaften bladeren ----------
function openVak(id, plaatId = null) {
  staat.vak = id;
  staat.alleenOpen = false;
  staat.behoud.clear();
  staat.huidig = plaatId;
  // Sleutel weg, zodat de kaften van het vorige vak zeker verdwijnen (ook als dit vak leeg is).
  delete $('#kaften').dataset.sleutel;
  toonScherm('vak');
  renderVak();
}

function zichtbareKaften() {
  return kaftenInVak(staat.platen, staat.vak, staat.alleenOpen, staat.behoud);
}

function renderVak() {
  const id = staat.vak;
  if (!id) return;
  const t = telling(staat.platen, id);
  $('#vakTitel').textContent = vakNaam(id);
  $('#telGoed').textContent = t.herkend;
  $('#telOpen').textContent = t.twijfel + t.onbekend;
  $('#filterOpen').classList.toggle('aan', staat.alleenOpen);
  $('#vakLeeg').hidden = t.totaal === 0;
  $('#vakStand').classList.toggle('leeg', t.totaal === 0);

  const bezigFoto = staat.bezig.get(id);
  $('#bezig').hidden = !bezigFoto;
  if (bezigFoto) $('#bezig img').src = staat.fotoUrls.get(bezigFoto) ?? '';

  // Wat tijdens het filteren herkend wordt, blijft staan; het filter loslaten ruimt het op.
  // Dat zijn de kaften die al in beeld stonden en niet meer open zijn.
  if (staat.alleenOpen) {
    for (const pid of ($('#kaften').dataset.sleutel ?? '').split(',')) {
      const p = staat.perId.get(pid);
      if (p && p.status !== 'twijfel' && p.status !== 'onbekend') staat.behoud.add(pid);
    }
  }
  const lijst = zichtbareKaften();
  $('#leegVak').hidden = !(t.totaal === 0 && !bezigFoto);
  $('#bladeren').hidden = lijst.length === 0;
  renderKaften(lijst);
  renderVakBalk();
  toonHuidig();
}

function renderKaften(lijst) {
  const doos = $('#kaften');
  const sleutel = lijst.map((p) => p.id).join(',');
  const opnieuw = doos.dataset.sleutel !== sleutel;
  if (opnieuw) {
    doos.innerHTML = '';
    for (const p of lijst) {
      const k = maak('article');
      k.dataset.id = p.id;
      vulKaft(k, p);
      doos.append(k);
    }
    doos.dataset.sleutel = sleutel;
  } else {
    for (const k of doos.children) vulKaft(k, staat.perId.get(k.dataset.id));
  }
  if (!lijst.some((p) => p.id === staat.huidig)) staat.huidig = lijst[0]?.id ?? null;
  // Alleen na opnieuw opbouwen terugspringen naar de huidige kaft: anders vecht het met het vegen.
  const i = lijst.findIndex((p) => p.id === staat.huidig);
  if (opnieuw && i >= 0) requestAnimationFrame(() => scrollNaar(i, false));
}

function vulKaft(k, p) {
  if (!p) return;
  const handtekening = [p.status, p.titel, p.artiest, p.jaar, p.hoes, p.hoesFotoId].join('|');
  k.className = `kaft ${p.status}`;
  if (k.dataset.h === handtekening) return;
  k.dataset.h = handtekening;
  k.innerHTML = '';

  const hoes = maak('button', 'hoes');
  hoes.setAttribute('aria-label', [p.artiest, p.titel].filter(Boolean).join(' – ') || 'Onbekende plaat');
  const titel = p.titel || p.gelezen?.titel || '';
  const artiest = p.artiest || p.gelezen?.artiest || '';
  const gemaakt = maak('div', 'gemaakt');
  gemaakt.style.backgroundColor = kaftKleur(artiest || p.rugTekst || p.id);
  if (p.status === 'bezig') {
    gemaakt.classList.add('wacht');
  } else if (!titel && !artiest) {
    gemaakt.append(maak('span', 'vraag', '?'));
    if (p.rugTekst) gemaakt.append(maak('span', 'rugtekst', p.rugTekst));
  } else {
    gemaakt.append(maak('span', 'a', artiest), maak('span', 't', titel));
  }
  hoes.append(gemaakt);
  if (p.hoes || p.hoesFotoId) {
    const img = maak('img');
    img.alt = '';
    img.loading = 'lazy';
    img.onerror = () => img.remove();
    if (p.hoes) img.src = p.hoes;
    else fotoUrl(p.hoesFotoId).then((u) => { if (u) img.src = u; });
    hoes.append(img);
  }
  hoes.onclick = () => openPlaat(p);

  const onder = maak('div', 'onder');
  onder.append(maak('b', null, titel || (p.status === 'bezig' ? '…' : '?')));
  onder.append(maak('span', null, [artiest, p.jaar].filter(Boolean).join(' · ')));
  k.append(hoes, onder);

  if (p.status === 'twijfel' || p.status === 'onbekend') {
    const acties = maak('div', 'acties');
    const foto = maak('button', 'knop hoofd');
    foto.innerHTML = `${icoon('hoes')}Hoes`;
    foto.onclick = () => vraagHoes(p);
    const pen = maak('button', 'knop');
    pen.innerHTML = `${icoon('pen')}Zelf invullen`;
    pen.onclick = () => openPlaat(p);
    acties.append(foto, pen);
    k.append(acties);
  }
}

function scrollNaar(i, glad = true) {
  const doos = $('#kaften');
  const k = doos.children[i];
  if (!k) return;
  doos.scrollTo({ left: k.offsetLeft - (doos.clientWidth - k.offsetWidth) / 2, behavior: glad ? 'smooth' : 'instant' });
}

function stap(richting) {
  const lijst = zichtbareKaften();
  const i = lijst.findIndex((p) => p.id === staat.huidig);
  const nieuw = Math.max(0, Math.min(lijst.length - 1, i + richting));
  if (nieuw === i || !lijst[nieuw]) return;
  staat.huidig = lijst[nieuw].id;
  scrollNaar(nieuw);
  toonHuidig();
}

// Welke kaft staat in het midden? Die is de huidige.
let scrollTik = 0;
function bijScrollen() {
  cancelAnimationFrame(scrollTik);
  scrollTik = requestAnimationFrame(() => {
    const doos = $('#kaften');
    const midden = doos.scrollLeft + doos.clientWidth / 2;
    let beste = null;
    let afstand = Infinity;
    for (const k of doos.children) {
      const d = Math.abs(k.offsetLeft + k.offsetWidth / 2 - midden);
      if (d < afstand) {
        afstand = d;
        beste = k;
      }
    }
    if (beste && beste.dataset.id !== staat.huidig) {
      staat.huidig = beste.dataset.id;
      toonHuidig();
    }
  });
}

function toonHuidig() {
  const lijst = zichtbareKaften();
  const i = lijst.findIndex((p) => p.id === staat.huidig);
  $('#kaftTeller').textContent = lijst.length ? `${i + 1} / ${lijst.length}` : '';
  $('#vorige').disabled = i <= 0;
  $('#volgende').disabled = i >= lijst.length - 1;
  for (const k of $('#kaften').children) k.classList.toggle('vooraan', k.dataset.id === staat.huidig);
  $('#vakBalk').querySelectorAll('.streep').forEach((s) => s.classList.toggle('doel', s.dataset.id === staat.huidig));
  clearTimeout(toonHuidig.timer);
  toonHuidig.timer = setTimeout(toonRug, 120);
}

// De strook van het vak: één streepje per plaat; tik om erheen te gaan.
function renderVakBalk() {
  const balk = $('#vakBalk');
  balk.innerHTML = '';
  for (const p of platenInVak(staat.platen, staat.vak)) {
    const s = maak('span', `streep ${p.status}`);
    s.dataset.id = p.id;
    balk.append(s);
  }
  balk.hidden = !balk.children.length;
}

function naarPlaatInVak(id) {
  const p = staat.perId.get(id);
  if (!p) return;
  if (staat.alleenOpen && p.status !== 'twijfel' && p.status !== 'onbekend') {
    staat.alleenOpen = false;
    staat.huidig = id;
    renderVak();
    return;
  }
  staat.huidig = id;
  const i = zichtbareKaften().findIndex((x) => x.id === id);
  scrollNaar(i);
  toonHuidig();
}

// Uitsnede van de vakfoto rond de huidige rug: zo zie je waar hij staat.
async function toonRug() {
  const doos = $('#rugBeeld');
  const p = staat.perId.get(staat.huidig);
  if (!p?.fotoId || !p.rugBox) {
    doos.innerHTML = '';
    return;
  }
  let u = staat.uitsneden.get(p.id);
  if (!u) {
    const foto = await haalFoto(p.fotoId);
    if (!foto) return;
    u = await rugUitsnede(foto.blob, p.rugBox, foto.breedte, foto.hoogte, 640, 0.6);
    staat.uitsneden.set(p.id, u);
  }
  if (staat.huidig !== p.id) return;
  const wrap = maak('div', 'uitsnede');
  const img = maak('img');
  img.src = u.url;
  img.alt = '';
  const m = maak('div', 'markeer');
  m.style.left = `${u.markeer.links}%`;
  m.style.width = `${u.markeer.breedte}%`;
  wrap.append(img, m);
  doos.replaceChildren(wrap);
}

// ---------- Plaat-blad ----------
function vakPlattegrond(vak) {
  const kast = opslag.kast;
  const grid = maak('div', 'minikast');
  grid.style.gridTemplateColumns = `repeat(${kast.kolommen}, 1fr)`;
  for (const id of alleVakken(kast)) {
    const i = maak('i');
    if (id === vak) i.className = 'hier';
    grid.append(i);
  }
  return grid;
}

async function openPlaat(plaat) {
  const dlg = $('#plaatDialoog');
  const el = $('.inhoud', dlg);
  el.innerHTML = '';
  const sluit = maak('button', 'sluiten');
  sluit.innerHTML = icoon('sluit');
  sluit.onclick = () => dlg.close();
  el.append(sluit);

  const kop = maak('div', 'kop');
  const hoes = maak('img', 'grotehoes');
  hoes.alt = '';
  if (plaat.hoes) hoes.src = plaat.hoes;
  else if (plaat.hoesFotoId) fotoUrl(plaat.hoesFotoId).then((u) => { if (u) hoes.src = u; });
  const tekst = maak('div');
  tekst.append(maak('h3', null, plaat.titel || plaat.gelezen?.titel || (plaat.status === 'bezig' ? '…' : '?')));
  tekst.append(maak('div', null, plaat.artiest || plaat.gelezen?.artiest || ''));
  tekst.append(maak('div', 'sub', [plaat.jaar, plaat.label, plaat.catno].filter(Boolean).join(' · ')));
  if (plaat.genres?.length) tekst.append(maak('div', 'sub', [...plaat.genres, ...(plaat.stijlen ?? [])].join(', ')));
  const { index, totaal } = plekInVak(plaat, staat.platen);
  const waar = maak('div', 'waar');
  waar.append(vakPlattegrond(plaat.vakId));
  const info = maak('div', 'plekinfo');
  info.innerHTML = `<b>${vakNaam(plaat.vakId)}</b>${index + 1} / ${totaal}`;
  waar.append(info);
  tekst.append(waar);
  kop.append(hoes, tekst);
  el.append(kop);
  el.append(maak('div', `status-band ${plaat.status}`));

  // Kandidaten bij twijfel (of om een andere te kiezen)
  if (plaat.kandidaten?.length) {
    const grid = maak('div', 'kandidaten');
    for (const k of plaat.kandidaten) {
      const b = maak('button', 'kandidaat');
      if (k.discogsId === plaat.discogsId && plaat.status === 'herkend') b.classList.add('huidig');
      const img = maak('img');
      img.alt = '';
      img.loading = 'lazy';
      if (k.hoes) img.src = k.hoes;
      b.append(img, maak('span', null, `${k.artiest} – ${k.titel}${k.jaar ? ` (${k.jaar})` : ''}`));
      b.onclick = async () => {
        const vorigeId = plaat.discogsId;
        const vorigeInstance = plaat.discogsInstanceId;
        kies(plaat, k);
        if (vorigeId && vorigeId !== k.discogsId) ruimOudOp(plaat, vorigeId, vorigeInstance);
        else if (vorigeId === k.discogsId) plaat.discogsInstanceId = vorigeInstance;
        geluid.goed();
        dlg.close();
        await bewaarPlaten([plaat]);
        synchroniseer();
      };
      grid.append(b);
    }
    el.append(grid);
  }

  // Zonder Discogs: zelf artiest, titel en jaar invullen.
  if (!discogs() && plaat.status !== 'bezig') {
    const vorm = maak('form', 'handzoek');
    const velden = [['artiest', 'Artiest'], ['titel', 'Titel'], ['jaar', 'Jaar']].map(([naam, hint]) => {
      const veld = maak('input');
      veld.name = naam;
      veld.placeholder = hint;
      veld.value = plaat[naam] || plaat.gelezen?.[naam] || '';
      if (naam === 'jaar') {
        veld.inputMode = 'numeric';
        veld.style.maxWidth = '5em';
      }
      vorm.append(veld);
      return veld;
    });
    const knop = maak('button', 'knop hoofd', '✓');
    vorm.append(knop);
    vorm.onsubmit = async (e) => {
      e.preventDefault();
      const [artiest, titel, jaar] = velden.map((v) => v.value.trim());
      Object.assign(plaat, { artiest, titel, jaar: Number(jaar) || null, status: artiest || titel ? 'herkend' : plaat.status });
      geluid.goed();
      dlg.close();
      await bewaarPlaten([plaat]);
    };
    el.append(vorm);
  }

  // Zelf zoeken in Discogs
  if (discogs() && plaat.status !== 'bezig') {
    const vorm = maak('form', 'handzoek');
    const veld = maak('input');
    veld.type = 'search';
    veld.placeholder = 'Artiest titel';
    veld.value = [plaat.artiest || plaat.gelezen?.artiest, plaat.titel || plaat.gelezen?.titel].filter(Boolean).join(' ');
    const knop = maak('button', 'knop');
    knop.innerHTML = icoon('zoek');
    vorm.append(veld, knop);
    vorm.onsubmit = async (e) => {
      e.preventDefault();
      try {
        const gelezen = { tekst: veld.value, artiest: '', titel: veld.value };
        const res = await discogs().zoek({ tekst: veld.value });
        plaat.kandidaten = rangschik(gelezen, res).slice(0, 9).map(({ kandidaat }) => naarPlaat(kandidaat));
        openPlaat(plaat);
      } catch (fout) {
        meld(fout.message);
      }
    };
    el.append(vorm);
  }

  const knoppen = maak('div', 'knoppen');
  const hoesKnop = maak('button', `knop${plaat.status === 'herkend' ? '' : ' hoofd'}`);
  hoesKnop.innerHTML = icoon('hoes');
  hoesKnop.setAttribute('aria-label', 'Hoes fotograferen');
  hoesKnop.onclick = () => vraagHoes(plaat);
  const links = maak('button', 'knop');
  links.innerHTML = icoon('links');
  links.setAttribute('aria-label', 'Plek naar links');
  links.onclick = async () => { await bewaarPlaten(verschuif(staat.platen, plaat, -1)); openPlaat(plaat); };
  const rechtsKnop = maak('button', 'knop');
  rechtsKnop.innerHTML = icoon('rechts');
  rechtsKnop.setAttribute('aria-label', 'Plek naar rechts');
  rechtsKnop.onclick = async () => { await bewaarPlaten(verschuif(staat.platen, plaat, 1)); openPlaat(plaat); };
  const weg = maak('button', 'knop');
  weg.innerHTML = icoon('weg');
  weg.setAttribute('aria-label', 'Verwijderen');
  weg.onclick = async () => {
    dlg.close();
    if (!(await bevestig('Plaat verwijderen?'))) return;
    await verwijderPlaten([plaat]);
  };
  knoppen.append(hoesKnop, links, rechtsKnop, weg);
  if (plaat.discogsUrl) {
    const a = maak('a', 'knop');
    a.href = plaat.discogsUrl;
    a.target = '_blank';
    a.rel = 'noopener';
    a.innerHTML = `${icoon('uit')}Discogs`;
    knoppen.append(a);
  }
  el.append(knoppen);
  if (!dlg.open) dlg.showModal();
}

// ---------- Kast ----------
function lijstVan(platen) {
  const ul = maak('ul', 'lijst');
  for (const p of platen) {
    const li = maak('li');
    const img = maak('div', 'hoesje');
    if (p.hoes) img.style.backgroundImage = `url("${p.hoes}")`;
    else img.style.backgroundColor = kaftKleur(p.artiest || p.rugTekst || p.id);
    const tekst = maak('div', 'tekst');
    tekst.append(maak('b', null, p.titel || p.gelezen?.titel || p.rugTekst || '?'));
    tekst.append(maak('span', null, [p.artiest || p.gelezen?.artiest, p.jaar].filter(Boolean).join(' · ')));
    li.append(maak('span', `stip ${p.status}`), img, tekst, maak('span', 'vaklabel', vakNaam(p.vakId)));
    li.onclick = () => openVak(p.vakId, p.id);
    ul.append(li);
  }
  return ul;
}

// De kast als raster, met per vak een streepje per plaat in de kleur van zijn status.
function renderKast({ treffers = null } = {}) {
  const kast = opslag.kast;
  const grid = maak('div', 'kastgrid');
  grid.style.gridTemplateColumns = `repeat(${kast.kolommen}, 1fr)`;
  if (treffers) grid.classList.add('zoekt');
  for (let r = 0; r < kast.rijen; r++) {
    for (let k = 0; k < kast.kolommen; k++) {
      const id = vakId(r, k);
      const vak = maak('button', 'vak');
      vak.dataset.vak = id;
      vak.setAttribute('aria-label', `Vak ${vakNaam(id)}`);
      const inVak = platenInVak(staat.platen, id);
      const t = telling(staat.platen, id);
      vak.append(maak('span', 'naam', vakNaam(id)));
      if (t.totaal) {
        const aantal = maak('span', 'aantal');
        aantal.append(maak('b', 'goed', String(t.herkend)));
        const open = t.twijfel + t.onbekend;
        if (open) aantal.append(maak('b', 'open', String(open)));
        vak.append(aantal);
      } else {
        const leeg = maak('span', 'leegteken');
        leeg.innerHTML = icoon('camera');
        vak.append(leeg);
      }
      if (staat.bezig.has(id)) vak.classList.add('bezig');
      const ruggen = maak('div', 'ruggen');
      if (inVak.length > 30) ruggen.classList.add('vol');
      for (const p of inVak) {
        const s = maak('span', `streep ${p.status}`);
        if (treffers?.has(p.id)) {
          s.classList.add('treffer');
          vak.classList.add('heeft-treffer');
        }
        ruggen.append(s);
      }
      vak.append(ruggen);
      vak.onclick = () => openVak(id);
      grid.append(vak);
    }
  }
  return grid;
}

function renderKastScherm() {
  const { tekst, genre, decennium } = staat.zoek;
  const zoektIets = !!(tekst.trim() || genre || decennium);
  const resultaat = zoektIets ? zoek(staat.platen, staat.zoek) : [];
  const grid = renderKast({ treffers: zoektIets ? new Set(resultaat.map((p) => p.id)) : null });
  grid.id = 'kastKaart';
  $('#kastKaart').replaceWith(grid);
  const totaal = telling(staat.platen);
  $('#telTotaal').textContent = totaal.totaal;
  $('#telHerkend').textContent = totaal.herkend;
  $('#telNiet').textContent = totaal.twijfel + totaal.onbekend;
  $('#kastHint').hidden = staat.platen.length > 0;

  const { genres, decennia } = facetten(staat.platen);
  const chips = $('#facetten');
  chips.innerHTML = '';
  for (const d of decennia) {
    const b = maak('button', decennium === d ? 'aan' : '', `'${String(d).slice(2)}`);
    b.onclick = () => { staat.zoek.decennium = decennium === d ? null : d; renderKastScherm(); };
    chips.append(b);
  }
  for (const g of genres.slice(0, 14)) {
    const b = maak('button', genre === g ? 'aan' : '', g);
    b.onclick = () => { staat.zoek.genre = genre === g ? '' : g; renderKastScherm(); };
    chips.append(b);
  }

  const gesorteerd = resultaat.sort((a, b) => a.vakId.localeCompare(b.vakId) || a.positie - b.positie).slice(0, 200);
  const lijst = lijstVan(gesorteerd);
  lijst.id = 'zoekLijst';
  $('#zoekLijst').replaceWith(lijst);
}

// ---------- Instellingen ----------
function renderInstellingen() {
  $('#claudeSleutel').value = opslag.claude;
  $('#discogsToken').value = opslag.discogs;
  $('#autoDiscogs').checked = opslag.auto;
  for (const r of document.querySelectorAll('input[name="niveau"]')) r.checked = r.value === opslag.niveau;
  $('#kastRijen').value = opslag.kast.rijen;
  $('#kastKolommen').value = opslag.kast.kolommen;
  renderStatistiek();
}

function renderStatistiek() {
  const tel = (f) => staat.platen.filter(f).length;
  $('#statistiek').innerHTML = `
    <div><b>${staat.platen.length}</b> platen</div>
    <div><span class="stip"></span>${tel((p) => p.status === 'herkend')} herkend</div>
    <div><span class="stip twijfel"></span>${tel((p) => p.status === 'twijfel')} twijfel</div>
    <div><span class="stip onbekend"></span>${tel((p) => p.status === 'onbekend')} onbekend</div>
    <div class="alleen-app">${tel((p) => p.discogsInstanceId)} in Discogs</div>`;
}

function exporteer() {
  const data = { versie: 1, kast: opslag.kast, platen: staat.platen };
  const a = maak('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = `lpcollector-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

async function importeer(bestand) {
  const data = JSON.parse(await bestand.text());
  if (!Array.isArray(data.platen)) throw new Error('Geen geldig bestand');
  if (!(await bevestig(`${data.platen.length} platen importeren? Bestaande platen met hetzelfde id worden overschreven.`))) return;
  if (data.kast) opslag.kast = data.kast;
  await bewaarPlaten(data.platen);
  renderInstellingen();
}

// ---------- Start ----------
async function laadPlaten() {
  try {
    const geladen = await (await opslagBron).alle();
    for (const p of geladen) {
      // Een plaat die midden in het werk bleef hangen, krijgt een vraagteken.
      if (p.status === 'bezig') p.status = p.discogsId ? 'twijfel' : 'onbekend';
    }
    neemOp(geladen);
  } catch (e) {
    meld(e.message ?? 'Collectie laden mislukt');
  }
  verversOverzicht();
  synchroniseer();
}

function start() {
  document.body.classList.toggle('artifact', alsArtifact());

  $('#naarKast').onclick = () => toonScherm('kast');
  $('#naarInstellingen').onclick = () => toonScherm(actief('instellingen') ? 'kast' : 'instellingen');
  $('#zoekveld').oninput = (e) => { staat.zoek.tekst = e.target.value; renderKastScherm(); };

  // Vak
  $('#terug').onclick = () => toonScherm('kast');
  const kiesFoto = (e) => {
    const bestand = e.target.files[0];
    e.target.value = '';
    fotoGekozen(bestand, staat.vak).catch((fout) => meld(fout.message ?? String(fout)));
  };
  $('#fotoInvoer').onchange = kiesFoto;
  $('#fotoInvoerLeeg').onchange = kiesFoto;
  $('#hoesInvoer').onchange = async (e) => {
    const bestand = e.target.files[0];
    e.target.value = '';
    const doel = staat.hoesVoor;
    staat.hoesVoor = null;
    if (!bestand || !doel) return;
    geluid.klik();
    try {
      const bmp = await createImageBitmap(bestand);
      const jpeg = await naarJpeg(bmp, bmp.width, bmp.height);
      bmp.close?.();
      await verwerkHoes(jpeg, doel);
    } catch (fout) {
      meld(fout.message ?? String(fout));
    }
  };
  $('#filterOpen').onclick = () => {
    staat.alleenOpen = !staat.alleenOpen;
    staat.behoud.clear();
    delete $('#kaften').dataset.sleutel;
    renderVak();
  };
  $('#vakLeeg').onclick = async () => {
    if (!(await bevestig(`Vak ${vakNaam(staat.vak)} leegmaken?`))) return;
    await verwijderPlaten(platenInVak(staat.platen, staat.vak));
  };
  $('#vorige').onclick = () => stap(-1);
  $('#volgende').onclick = () => stap(1);
  $('#kaften').addEventListener('scroll', bijScrollen, { passive: true });
  $('#vakBalk').onclick = (e) => {
    const s = e.target.closest('.streep');
    if (s) naarPlaatInVak(s.dataset.id);
  };
  document.addEventListener('keydown', (e) => {
    if (!actief('vak') || document.querySelector('dialog[open]') || e.target.matches('input, textarea')) return;
    if (e.key === 'ArrowLeft') stap(-1);
    if (e.key === 'ArrowRight') stap(1);
  });

  // Instellingen
  $('#claudeSleutel').onchange = (e) => { opslag.claude = e.target.value; };
  for (const r of document.querySelectorAll('input[name="niveau"]')) {
    r.onchange = () => { if (r.checked) opslag.niveau = r.value; };
  }
  $('#discogsToken').onchange = (e) => { opslag.discogs = e.target.value; $('#discogsWie').textContent = ''; verversSyncTeller(); };
  $('#autoDiscogs').onchange = (e) => { opslag.auto = e.target.checked; if (e.target.checked) synchroniseer(); };
  $('#discogsTest').onclick = async () => {
    opslag.discogs = $('#discogsToken').value;
    try {
      const naam = await discogs().identiteit();
      $('#discogsWie').textContent = `✓ ${naam}`;
    } catch (e) {
      $('#discogsWie').textContent = '';
      meld(e.message ?? 'Geen verbinding met Discogs');
    }
  };
  const kastWijzig = () => {
    const rijen = Math.max(1, Math.min(12, Number($('#kastRijen').value) || 1));
    const kolommen = Math.max(1, Math.min(12, Number($('#kastKolommen').value) || 1));
    opslag.kast = { rijen, kolommen };
    verversOverzicht();
  };
  $('#kastRijen').onchange = kastWijzig;
  $('#kastKolommen').onchange = kastWijzig;
  $('#syncNu').onclick = () => synchroniseer(true);
  $('#exporteer').onclick = exporteer;
  $('#importeer').onchange = (e) => importeer(e.target.files[0]).catch((fout) => meld(fout.message));

  for (const dlg of document.querySelectorAll('dialog')) {
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }

  verversSyncTeller();
  if (!opslag.claude && !alsArtifact()) toonScherm('instellingen');
  else toonScherm('kast');
  laadPlaten();

  if (!alsArtifact() && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

start();
