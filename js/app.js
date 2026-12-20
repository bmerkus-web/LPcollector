// De interface: scannen, kast met zoeken, instellingen.
import * as db from './db.js';
import { kiesOpslag, bewaarFoto, haalFoto } from './opslag.js';
import { alsArtifact } from './omgeving.js';
import { naarJpeg, rugUitsnede } from './beeld.js';
import { leesRuggen, leesHoes } from './herkenning.js';
import { Discogs } from './discogs.js';
import { verwerkRuggen, identificeer, kies, teSynchroniseren, weergave } from './scan.js';
import { STANDAARD_KAST, vakNaam, vakId, alleVakken, platenInVak, volgendePositie, plekInVak, verschuif } from './kast.js';
import { zoek, facetten } from './zoeken.js';
import { rangschik } from './match.js';
import { naarPlaat } from './discogs.js';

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
  get kast() { return { ...STANDAARD_KAST, ...JSON.parse(localStorage.getItem('lp.kast') ?? '{}') }; },
  set kast(v) { localStorage.setItem('lp.kast', JSON.stringify(v)); },
  get vak() { return localStorage.getItem('lp.vak') ?? '0-0'; },
  set vak(v) { localStorage.setItem('lp.vak', v); },
};

const staat = {
  platen: [],
  perId: new Map(),
  sessieFotos: [],
  hoesVoor: null,
  zoek: { tekst: '', genre: '', decennium: null },
  fotoUrls: new Map(),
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
async function bewaarPlaten(lijst) {
  for (const p of lijst) {
    if (!staat.perId.has(p.id)) staat.platen.push(p);
    staat.perId.set(p.id, p);
  }
  const schoon = lijst.map((p) => JSON.parse(JSON.stringify(p)));
  try {
    await (await opslagBron).bewaarVeel(schoon);
  } catch (e) {
    meld(e.message ?? 'Opslaan mislukt');
  }
  verversOverzicht();
}

async function verwijderPlaat(p) {
  staat.platen = staat.platen.filter((x) => x.id !== p.id);
  staat.perId.delete(p.id);
  await (await opslagBron).verwijder(p.id).catch((e) => meld(e.message ?? 'Verwijderen mislukt'));
  if (p.discogsDoorApp && p.discogsInstanceId && discogs()) {
    discogs().verwijder(p.discogsId, p.discogsInstanceId).catch((e) => meld(e.message));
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
function toonScherm(naam) {
  document.querySelectorAll('.scherm').forEach((s) => s.classList.toggle('actief', s.id === naam));
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('actief', b.dataset.scherm === naam));
  if (naam === 'scan') startCamera();
  else stopCamera();
  if (naam === 'kast') renderKastScherm();
  if (naam === 'instellingen') renderInstellingen();
}

function verversOverzicht() {
  renderVakKnop();
  verversSyncTeller();
  if ($('#kast').classList.contains('actief')) renderKastScherm();
  if ($('#instellingen').classList.contains('actief')) renderStatistiek();
  for (const f of staat.sessieFotos) tekenRuggen(f);
}

// ---------- Camera ----------
let stroom = null;
async function startCamera() {
  if (stroom) return;
  // Een artifact mag geen live camerabeeld; de sluiter opent dan de camera van de telefoon als bestandskiezer.
  if (alsArtifact()) {
    $('#geenCamera').hidden = false;
    return;
  }
  const video = $('#video');
  try {
    stroom = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
      audio: false,
    });
    video.srcObject = stroom;
    $('#geenCamera').hidden = true;
    const spoor = stroom.getVideoTracks()[0];
    $('#flits').hidden = !spoor.getCapabilities?.().torch;
  } catch {
    stroom = null;
    $('#geenCamera').hidden = false;
  }
}

function stopCamera() {
  stroom?.getTracks().forEach((t) => t.stop());
  stroom = null;
  $('#flits').classList.remove('aan');
}

async function wisselFlits() {
  const spoor = stroom?.getVideoTracks()[0];
  if (!spoor) return;
  const aan = !$('#flits').classList.contains('aan');
  await spoor.applyConstraints({ advanced: [{ torch: aan }] }).catch(() => {});
  $('#flits').classList.toggle('aan', aan);
}

function renderVakKnop() {
  const id = opslag.vak;
  const n = platenInVak(staat.platen, id).length;
  $('#vakKnop').innerHTML = `${icoon('kast')}<b>${vakNaam(id)}</b>${n}`;
}

function zetHoesModus(plaatId) {
  staat.hoesVoor = plaatId;
  $('#hoesKader').hidden = !plaatId;
  $('#scan').classList.toggle('hoesmodus', !!plaatId);
}

// ---------- Foto's verwerken ----------
let keten = Promise.resolve();

async function neemFoto(bron, breedte, hoogte) {
  if (!breedte || !hoogte) return;
  geluid.klik();
  const jpeg = await naarJpeg(bron, breedte, hoogte);
  if (staat.hoesVoor) return verwerkHoes(jpeg);
  return verwerkRugFoto(jpeg);
}

async function verwerkRugFoto(jpeg) {
  const vak = opslag.vak;
  const foto = { id: db.nieuwId(), soort: 'ruggen', vakId: vak, blob: jpeg.blob, breedte: jpeg.breedte, hoogte: jpeg.hoogte, datum: Date.now(), ruggen: [] };
  await bewaarFoto(foto);
  staat.fotoUrls.set(foto.id, URL.createObjectURL(jpeg.blob));
  const kaart = voegFotoKaartToe(foto);
  // De herkenning start meteen; het inpassen in het vak gaat op volgorde.
  const lezing = leesRuggen(opslag.claude, jpeg);
  lezing.catch(() => {});
  keten = keten.then(async () => {
    try {
      const ruggen = await lezing;
      const { nieuwe } = await verwerkRuggen({
        foto,
        ruggen,
        vakId: vak,
        platen: staat.platen,
        discogs: discogs(),
        nieuwId: db.nieuwId,
        bijVoortgang: (lijst) => {
          for (const p of lijst) {
            staat.perId.set(p.id, p);
            if (!staat.platen.includes(p)) staat.platen.push(p);
          }
          tekenRuggen(foto);
        },
      });
      await bewaarFoto(foto);
      await bewaarPlaten(nieuwe);
      kaart.classList.remove('bezig');
      tekenRuggen(foto);
      if (nieuwe.some((p) => p.status !== 'herkend')) geluid.twijfel();
      else geluid.goed();
      synchroniseer();
    } catch (e) {
      kaart.classList.remove('bezig');
      kaart.classList.add('fout');
      meld(e.message ?? String(e));
    }
  });
}

function voegFotoKaartToe(foto) {
  staat.sessieFotos.unshift(foto);
  const kaart = maak('div', 'fotokaart bezig');
  kaart.dataset.foto = foto.id;
  const scroller = maak('div', 'scroller');
  const binnen = maak('div', 'binnen');
  const img = maak('img');
  img.src = staat.fotoUrls.get(foto.id);
  img.alt = '';
  binnen.append(img);
  scroller.append(binnen);
  const dichterbij = maak('span', 'dichterbij');
  dichterbij.innerHTML = icoon('dichterbij');
  dichterbij.hidden = true;
  kaart.append(scroller, dichterbij);
  $('#resultaten').prepend(kaart);
  return kaart;
}

function tekenRuggen(foto) {
  const kaart = $(`.fotokaart[data-foto="${foto.id}"]`);
  if (!kaart) return;
  kaart.querySelectorAll('.rug').forEach((r) => r.remove());
  const binnen = $('.binnen', kaart);
  const scroller = $('.scroller', kaart);
  const { zoom, teVer } = weergave(foto.ruggen ?? [], foto.breedte, scroller.clientWidth);
  const eerder = binnen.style.width;
  binnen.style.width = `${zoom * 100}%`;
  $('.dichterbij', kaart).hidden = !teVer;
  // Na inzoomen beginnen bij de eerste rug, op halve hoogte: daar staat de tekst.
  if (zoom > 1 && eerder !== binnen.style.width) {
    const eerste = foto.ruggen?.[0]?.x_links ?? 0;
    requestAnimationFrame(() => {
      scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) / 2;
      scroller.scrollLeft = Math.max(0, (eerste / foto.breedte) * binnen.clientWidth - 8);
    });
  }
  for (const r of foto.ruggen ?? []) {
    const p = staat.perId.get(r.plaatId);
    const knop = maak('button', 'rug');
    const eigen = p && p.fotoId === foto.id;
    knop.classList.add(eigen ? p.status : 'overlap');
    knop.style.left = `${(r.x_links / foto.breedte) * 100}%`;
    knop.style.width = `${((r.x_rechts - r.x_links) / foto.breedte) * 100}%`;
    knop.setAttribute('aria-label', p ? `${p.artiest} ${p.titel}` : r.tekst);
    if (p) knop.onclick = () => openPlaat(p);
    binnen.append(knop);
  }
}

async function verwerkHoes(jpeg) {
  const doel = staat.hoesVoor;
  zetHoesModus(null);
  let plaat = staat.perId.get(doel);
  if (!plaat) {
    const vak = opslag.vak;
    plaat = { id: db.nieuwId(), vakId: vak, positie: volgendePositie(staat.platen, vak), artiest: '', titel: '', status: 'bezig', toegevoegd: Date.now() };
  }
  const foto = { id: db.nieuwId(), soort: 'hoes', vakId: plaat.vakId, blob: jpeg.blob, breedte: jpeg.breedte, hoogte: jpeg.hoogte, datum: Date.now() };
  await bewaarFoto(foto);
  plaat.hoesFotoId = foto.id;
  plaat.status = 'bezig';
  await bewaarPlaten([plaat]);
  openPlaat(plaat);
  try {
    const gelezen = await leesHoes(opslag.claude, jpeg);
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
  openPlaat(plaat);
  synchroniseer();
}

// Stond er al een (verkeerde) release in Discogs die de app had toegevoegd, haal die weg.
function ruimOudOp(plaat, vorigeId, vorigeInstance) {
  if (vorigeInstance && plaat.discogsDoorApp && discogs()) {
    discogs().verwijder(vorigeId, vorigeInstance).catch((e) => meld(e.message));
  }
  plaat.discogsInstanceId = null;
  plaat.discogsDoorApp = false;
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

function plekBalk(plaat) {
  const balk = maak('div', 'plekbalk');
  for (const p of platenInVak(staat.platen, plaat.vakId)) {
    const s = maak('span', `streep ${p.status}`);
    if (p.id === plaat.id) s.classList.add('doel');
    balk.append(s);
  }
  return balk;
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
  kop.append(hoes, tekst);
  el.append(kop);
  el.append(maak('div', `status-band ${plaat.status}`));

  // Waar staat hij?
  const { index, totaal } = plekInVak(plaat, staat.platen);
  const waar = maak('div', 'waar');
  const rechts = maak('div');
  rechts.append(plekBalk(plaat));
  const info = maak('div', 'plekinfo');
  info.innerHTML = `<b>${vakNaam(plaat.vakId)}</b>${index + 1} / ${totaal}`;
  rechts.append(info);
  waar.append(vakPlattegrond(plaat.vakId), rechts);
  el.append(waar);

  if (plaat.fotoId && plaat.rugBox) {
    const foto = await haalFoto(plaat.fotoId);
    if (foto) {
      const { url, markeer } = await rugUitsnede(foto.blob, plaat.rugBox, foto.breedte, foto.hoogte, 300);
      const wrap = maak('div', 'uitsnede');
      const img = maak('img');
      img.src = url;
      img.alt = '';
      const m = maak('div', 'markeer');
      m.style.left = `${markeer.links}%`;
      m.style.width = `${markeer.breedte}%`;
      wrap.append(img, m);
      el.append(wrap);
    }
  }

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
        await bewaarPlaten([plaat]);
        openPlaat(plaat);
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
      veld.placeholder = hint;
      veld.value = plaat[naam] ?? '';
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
      await bewaarPlaten([plaat]);
      openPlaat(plaat);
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
  hoesKnop.onclick = () => {
    dlg.close();
    zetHoesModus(plaat.id);
    toonScherm('scan');
  };
  const links = maak('button', 'knop');
  links.innerHTML = icoon('links');
  links.onclick = async () => { await bewaarPlaten(verschuif(staat.platen, plaat, -1)); openPlaat(plaat); };
  const rechtsKnop = maak('button', 'knop');
  rechtsKnop.innerHTML = icoon('rechts');
  rechtsKnop.onclick = async () => { await bewaarPlaten(verschuif(staat.platen, plaat, 1)); openPlaat(plaat); };
  const weg = maak('button', 'knop');
  weg.innerHTML = icoon('weg');
  weg.onclick = async () => {
    dlg.close();
    if (!(await bevestig('Plaat verwijderen?'))) return;
    await verwijderPlaat(plaat);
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

// ---------- Vakken ----------
function openVakKiezer() {
  const dlg = $('#vakDialoog');
  const el = $('.inhoud', dlg);
  el.innerHTML = '';
  const grid = renderKast({ klein: false });
  grid.querySelectorAll('.vak').forEach((v) => {
    v.onclick = () => {
      opslag.vak = v.dataset.vak;
      renderVakKnop();
      dlg.close();
    };
  });
  el.append(grid);
  dlg.showModal();
}

function openVak(id) {
  const dlg = $('#vakDialoog');
  const el = $('.inhoud', dlg);
  el.innerHTML = '';
  const sluit = maak('button', 'sluiten');
  sluit.innerHTML = icoon('sluit');
  sluit.onclick = () => dlg.close();
  const kop = maak('div', 'knoppen');
  const naam = maak('span', 'vaklabel', vakNaam(id));
  naam.style.fontSize = '28px';
  const scanKnop = maak('button', 'knop hoofd');
  scanKnop.innerHTML = icoon('camera');
  scanKnop.setAttribute('aria-label', 'Dit vak scannen');
  scanKnop.onclick = () => {
    opslag.vak = id;
    dlg.close();
    toonScherm('scan');
  };
  kop.append(naam, scanKnop);
  el.append(sluit, kop, lijstVan(platenInVak(staat.platen, id), true));
  dlg.showModal();
}

function lijstVan(platen, metNummer = false) {
  const ul = maak('ul', 'lijst');
  platen.forEach((p, i) => {
    const li = maak('li');
    const img = maak('div', 'hoesje');
    if (p.hoes) img.style.backgroundImage = `url("${p.hoes}")`;
    const tekst = maak('div', 'tekst');
    tekst.append(maak('b', null, p.titel || p.gelezen?.titel || p.rugTekst || '?'));
    tekst.append(maak('span', null, [p.artiest || p.gelezen?.artiest, p.jaar].filter(Boolean).join(' · ')));
    const label = maak('span', 'vaklabel', metNummer ? String(i + 1) : vakNaam(p.vakId));
    li.append(maak('span', `stip ${p.status}`), img, tekst, label);
    li.onclick = () => openPlaat(p);
    ul.append(li);
  });
  return ul;
}

// De kast als raster, met per vak een streepje per plaat.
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
      if (id === opslag.vak) vak.classList.add('gekozen');
      const inVak = platenInVak(staat.platen, id);
      vak.append(maak('span', 'naam', vakNaam(id)));
      if (inVak.length) vak.append(maak('span', 'aantal', String(inVak.length)));
      const ruggen = maak('div', 'ruggen');
      for (const p of inVak) {
        const s = maak('span', `streep ${p.status}`);
        if (treffers?.has(p.id)) {
          s.classList.add('treffer');
          vak.classList.add('heeft-treffer');
        }
        ruggen.append(s);
      }
      vak.append(ruggen);
      grid.append(vak);
    }
  }
  return grid;
}

function renderKastScherm() {
  const { tekst, genre, decennium } = staat.zoek;
  const actief = !!(tekst.trim() || genre || decennium);
  const resultaat = actief ? zoek(staat.platen, staat.zoek) : [];
  const grid = renderKast({ treffers: actief ? new Set(resultaat.map((p) => p.id)) : null });
  grid.id = 'kastKaart';
  grid.querySelectorAll('.vak').forEach((v) => { v.onclick = () => openVak(v.dataset.vak); });
  $('#kastKaart').replaceWith(grid);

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
  $('#kastRijen').value = opslag.kast.rijen;
  $('#kastKolommen').value = opslag.kast.kolommen;
  renderStatistiek();
}

function renderStatistiek() {
  const tel = (f) => staat.platen.filter(f).length;
  $('#statistiek').innerHTML = `
    <div><b>${staat.platen.length}</b></div>
    <div><span class="stip"></span>${tel((p) => p.status === 'herkend')}</div>
    <div><span class="stip twijfel"></span>${tel((p) => p.status === 'twijfel')}</div>
    <div><span class="stip onbekend"></span>${tel((p) => p.status === 'onbekend')}</div>
    <div>Discogs ${tel((p) => p.discogsInstanceId)}</div>`;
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
      if (!staat.perId.has(p.id)) staat.platen.push(p);
      staat.perId.set(p.id, p);
    }
  } catch (e) {
    meld(e.message ?? 'Collectie laden mislukt');
  }
  verversOverzicht();
  synchroniseer();
}

async function start() {
  document.body.classList.toggle('artifact', alsArtifact());

  document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => toonScherm(b.dataset.scherm); });
  $('#vakKnop').onclick = openVakKiezer;
  $('#sluiter').onclick = () => {
    const v = $('#video');
    if (stroom) neemFoto(v, v.videoWidth, v.videoHeight).catch((e) => meld(e.message));
    else $('#cameraInvoer').click();
  };
  $('#geenCamera').onclick = () => $('#cameraInvoer').click();
  const uitBestand = async (e) => {
    const bestand = e.target.files[0];
    e.target.value = '';
    if (!bestand) return;
    const bmp = await createImageBitmap(bestand);
    neemFoto(bmp, bmp.width, bmp.height).catch((fout) => meld(fout.message));
  };
  $('#bestand').onchange = uitBestand;
  $('#cameraInvoer').onchange = uitBestand;
  $('#hoesKnop').onclick = () => zetHoesModus(staat.hoesVoor ? null : 'nieuw');
  $('#hoesStop').onclick = () => zetHoesModus(null);
  $('#flits').onclick = wisselFlits;

  $('#zoekveld').oninput = (e) => { staat.zoek.tekst = e.target.value; renderKastScherm(); };

  $('#claudeSleutel').onchange = (e) => { opslag.claude = e.target.value; };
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
    if (!alleVakken(opslag.kast).includes(opslag.vak)) opslag.vak = '0-0';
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

  renderVakKnop();
  verversSyncTeller();
  if (!opslag.claude && !alsArtifact()) toonScherm('instellingen');
  else toonScherm('scan');
  laadPlaten();

  if (!alsArtifact() && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

start();
