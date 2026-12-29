// De interface: collectie, platenkast, een vak met fotostrook en platenbak, favorieten, instellingen.
import * as db from './db.js';
import { kiesOpslag, bewaarFoto, haalFoto, vraagBlijvendeOpslag } from './opslag.js';
import { alsArtifact, startScherm, naHetLaden } from './omgeving.js';
import { naarJpeg, voorbereidStroken, rugBeelden, grenzenInFoto, ligtGedraaid, draaiKwart } from './beeld.js';
import { stelVoor, neemPlekken, eigenRug, verzet, opMaat, ankersVan, vastOp } from './vernieuw.js';
import { leesRuggen, leesHoes, leesDraai, leesSmaak, leesNummers, zetKostenTeller, OPENAI_MODELLEN } from './herkenning.js';
import { PLAYLIST_NAAM, platenVanDeWeek, kiesNummer, nummerVraag, voorkeurUitAntwoord, beschrijving } from './playlist.js';
import { markeringenBijwerken, zetWeg } from './markering.js';
import { THEMAS, themaVan, terugkoppeling, beoordeel, smaakVan, weekVan, stapelsVanDeWeek, STAPEL_VERSIE, nieuweTelling, telBestand, maakProfiel, isLuisterBestand, stijlenUitCollectie, smaakVraag, stijlenUitAntwoord } from './ontdek.js';
import { leesZip } from './zip.js';
import { GEEN_ZOOM, knijp, zoomOm, schuif, dubbeltik } from './zoom.js';
import { Discogs, naarPlaat, vindInCollectie, gewoneTekst, artworkVan } from './discogs.js';
import { verwerkRuggen, verwerkOpnieuw, identificeer, kies, teSynchroniseren, plakPlaten, buurNa, neemOver, koppelExemplaar, opruimLijst } from './scan.js';
import { kastVan, ruimOp, naamVan, voorstelNaam, nieuwVak, hernoemVak, zonderVak, verhuisVak, platenInVak, plekInVak, verschuif, plaatsIn, voegLegeIn, soortVan, zetSoort, formaatVan, gemengd } from './kast.js';
import { zoek, facetten } from './zoeken.js';
import { rangschik } from './match.js';
import { telling, kaftenInVak, kaftKleur, plekOpFoto, sorteer, SORTERINGEN, draai, terugOpPlek, meestGedraaid, draaiDigitaal, aantalGedraaid } from './kaft.js';
import { Spotify, redirectVoor, albumLink, nummerLink, zoekLink, zoekLinks, zoekElders, videosVan, koppelNummers, spotifyIdVan, DIENSTEN, naTerugkomst } from './spotify.js';
import { Bak } from './bak.js';
import { Panorama } from './panorama.js';
import { xOpHoogte } from './ruggen.js';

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
  get openai() { return localStorage.getItem('lp.openai') ?? ''; },
  set openai(v) { localStorage.setItem('lp.openai', v.trim()); },
  get discogs() { return localStorage.getItem('lp.discogs') ?? ''; },
  set discogs(v) { localStorage.setItem('lp.discogs', v.trim()); },
  get auto() { return localStorage.getItem('lp.auto') !== '0'; },
  set auto(v) { localStorage.setItem('lp.auto', v ? '1' : '0'); },
  get niveau() { return localStorage.getItem('lp.niveau') ?? 'gebalanceerd'; },
  set niveau(v) { localStorage.setItem('lp.niveau', v); },
};

const staat = {
  topSoort: localStorage.getItem('lp.topsoort') ?? 'alles',
  favLijst: localStorage.getItem('lp.favlijst') ?? 'favoriet',
  platen: [],
  perId: new Map(),
  zoek: { tekst: '', genre: '', decennium: null, status: '', formaat: '' },
  sorteer: localStorage.getItem('lp.sorteer') ?? 'nieuw',
  weergave: localStorage.getItem('lp.weergave') ?? 'raster',
  fotoUrls: new Map(),
  fotoMeta: new Map(),
  // Het open vak, of alleen de niet herkende kaften getoond worden, en welke kaft vooraan staat.
  vak: null,
  alleenOpen: false,
  behoud: new Set(),
  huidig: null,
  // De kaften in de bak (volgorde) en hun sleutel, om te weten of de bak opnieuw moet.
  lijst: [],
  bakSleutel: null,
  scanVak: null,
  scanModus: 'erbij',
  // De plaat die nu een nieuwe plek krijgt.
  plaatsen: null,
  // Per vak de foto die nog herkend wordt.
  bezig: new Map(),
  hoesVoor: null,
  // De vakken van de kast; pas na het laden te vertrouwen (geladen).
  kast: { vakken: [] },
  geladen: false,
  // Platen die (nog) niet bewaard konden worden, per id.
  onbewaard: new Map(),
};

const vakNaam = (id) => naamVan(staat.kast, id);
const vakIds = () => staat.kast.vakken.map((v) => v.id);

// Als artifact staan de platen in de artifact-database; dat is pas na het laden bekend.
const opslagBron = kiesOpslag();

// Spotify: de tokens blijven op dit apparaat. In een artifact alleen zoeklinks.
const spotifyOpslag = {
  haal: () => { try { return JSON.parse(localStorage.getItem('lp.spotify')); } catch { return null; } },
  bewaar: (t) => (t ? localStorage.setItem('lp.spotify', JSON.stringify(t)) : localStorage.removeItem('lp.spotify')),
  haalPkce: () => { try { return JSON.parse(localStorage.getItem('lp.spotify.pkce')); } catch { return null; } },
  bewaarPkce: (v) => (v ? localStorage.setItem('lp.spotify.pkce', JSON.stringify(v)) : localStorage.removeItem('lp.spotify.pkce')),
};
let spotifyClient = null;
function spotify() {
  if (alsArtifact()) return null;
  spotifyClient ??= new Spotify(spotifyOpslag);
  return spotifyClient;
}
const spotifyGekoppeld = () => !!spotify()?.gekoppeld;

const sleutels = () => ({ claude: opslag.claude, openai: opslag.openai });

// ---------- Kosten van de herkenning ----------
// Per model: aantal verzoeken, tokens en dollars; plus de laatste verzoeken.
const MODELNAMEN = {
  'claude-haiku-5-5': 'Claude Haiku 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-opus-5-5': 'Claude Opus 5.5',
  ...Object.fromEntries(Object.entries(OPENAI_MODELLEN).map(([id, m]) => [id, m.naam])),
};
function leesKosten() {
  try {
    return JSON.parse(localStorage.getItem('lp.kosten')) ?? null;
  } catch {
    return null;
  }
}
function telKosten(k) {
  const kosten = leesKosten() ?? { sinds: Date.now(), perModel: {}, laatste: [] };
  const m = (kosten.perModel[k.model] ??= { verzoeken: 0, foto: 0, hoes: 0, invoer: 0, uitvoer: 0, dollar: 0, onbekend: 0 });
  m.verzoeken += 1;
  if (k.soort === 'hoes') m.hoes += 1;
  else if (k.soort !== 'smaak') m.foto += 1;
  m.invoer += k.invoer;
  m.uitvoer += k.uitvoer;
  if (k.dollar == null) m.onbekend += 1;
  else m.dollar += k.dollar;
  kosten.laatste = [{ model: k.model, soort: k.soort, dollar: k.dollar, tijd: k.tijd }, ...kosten.laatste].slice(0, 10);
  localStorage.setItem('lp.kosten', JSON.stringify(kosten));
  verversKosten();
}
const dollars = (n) => (n == null ? '?' : `$${n.toLocaleString('nl-NL', { minimumFractionDigits: n < 0.1 ? 4 : 2, maximumFractionDigits: n < 0.1 ? 4 : 2 })}`);
function verversKosten() {
  const doos = $('#kostenOverzicht');
  if (!doos) return;
  const kosten = leesKosten();
  const modellen = Object.entries(kosten?.perModel ?? {});
  $('#kostenWissen').hidden = !modellen.length;
  if (!modellen.length) {
    doos.replaceChildren(maak('p', 'sub', 'Nog niets herkend.'));
    return;
  }
  const tabel = maak('table', 'kosten');
  const kop = maak('tr');
  for (const t of ['Model', "Foto's", 'Per foto', 'Totaal']) kop.append(maak('th', null, t));
  tabel.append(kop);
  let totaal = 0;
  for (const [model, m] of modellen.sort((a, b) => b[1].dollar - a[1].dollar)) {
    totaal += m.dollar;
    const rij = maak('tr');
    const bekend = m.verzoeken - m.onbekend;
    rij.append(
      maak('td', null, MODELNAMEN[model] ?? model),
      maak('td', null, m.hoes ? `${m.foto} + ${m.hoes} hoes` : String(m.foto)),
      maak('td', null, bekend ? dollars(m.dollar / bekend) : '?'),
      maak('td', null, dollars(m.dollar)),
    );
    tabel.append(rij);
  }
  const voet = maak('tr', 'totaal');
  voet.append(maak('td', null, 'Samen'), maak('td'), maak('td'), maak('td', null, dollars(totaal)));
  tabel.append(voet);
  const laatste = maak('ul', 'laatste');
  for (const l of kosten.laatste ?? []) {
    const tijd = new Date(l.tijd).toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    laatste.append(maak('li', null, `${tijd} · ${MODELNAMEN[l.model] ?? l.model} · ${l.soort === 'hoes' ? 'hoes' : l.soort === 'smaak' ? 'smaak' : 'vakfoto'} · ${dollars(l.dollar)}`));
  }
  const sinds = new Date(kosten.sinds).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' });
  doos.replaceChildren(tabel, maak('p', 'sub', `Sinds ${sinds}, berekend uit de tokens die de diensten terugmelden.`), laatste);
}

let discogsClient = null;
function discogs() {
  if (alsArtifact() || !opslag.discogs) return null;
  if (!discogsClient || discogsClient.token !== opslag.discogs) discogsClient = new Discogs(opslag.discogs);
  return discogsClient;
}

// ---------- Geluid en trilling ----------
let audio = null;
function toon(frequenties, duur = 0.09, sterkte = 0.12) {
  try {
    audio ??= new AudioContext();
    let t = audio.currentTime;
    for (const f of frequenties) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = f;
      gain.gain.setValueAtTime(sterkte, t);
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
  tik: () => { toon([2400], 0.012, 0.03); navigator.vibrate?.(4); },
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
  for (const p of lijst) staat.onbewaard.set(p.id, p);
  await probeerBewaren();
  verversOverzicht();
}

// Alles wat nog niet bewaard is, opnieuw proberen. Lukt het niet, dan blijft het
// in de lijst; de knop "Niet bewaard" en een nieuwe poging over 20 s volgen.
async function probeerBewaren() {
  clearTimeout(probeerBewaren.timer);
  const bron = await opslagBron;
  const lijst = [...staat.onbewaard.values()];
  let fout = null;
  for (const p of lijst) {
    try {
      await bron.bewaarVeel([JSON.parse(JSON.stringify(p))]);
      if (staat.onbewaard.get(p.id) === p) staat.onbewaard.delete(p.id);
    } catch (e) {
      fout = e;
      break;
    }
  }
  if (fout) {
    if (!probeerBewaren.gemeld) meld(`Niet bewaard: ${fout.message ?? 'opslaan mislukt'}`);
    probeerBewaren.gemeld = true;
    probeerBewaren.timer = setTimeout(probeerBewaren, 20000);
  } else {
    probeerBewaren.gemeld = false;
    if (bron.soort === 'lokaal' && lijst.length && !probeerBewaren.blijvend) {
      probeerBewaren.blijvend = true;
      vraagBlijvendeOpslag();
    }
  }
  verversBewaard(bron);
}

function verversBewaard(bron) {
  const knop = $('#nietBewaard');
  knop.hidden = !(staat.onbewaard.size || bron?.tijdelijk || staat.laadFout);
}

async function bewaarKast(kast) {
  if (!staat.geladen) {
    meld('De collectie is nog niet geladen');
    return false;
  }
  staat.kast = kast;
  try {
    await (await opslagBron).bewaarKast(kast);
    return true;
  } catch (e) {
    meld(`Kast niet bewaard: ${e.message ?? 'opslaan mislukt'}`);
    return false;
  } finally {
    verversOverzicht();
  }
}

async function verwijderPlaten(lijst) {
  const weg = new Set(lijst.map((p) => p.id));
  staat.platen = staat.platen.filter((x) => !weg.has(x.id));
  const bron = await opslagBron;
  for (const p of lijst) {
    staat.perId.delete(p.id);
    await bron.verwijder(p.id).catch((e) => meld(e.message ?? 'Verwijderen mislukt'));
  }
  const { verwijder, overgedragen } = opruimLijst(lijst, staat.platen);
  if (overgedragen.length) await bewaarPlaten(overgedragen);
  if (discogs()) {
    for (const x of verwijder) discogs().verwijder(x.releaseId, x.instanceId).catch((e) => meld(e.message));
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
let collectieCache = null;

// De eigen Discogs-collectie, hooguit elke 10 minuten opnieuw opgehaald.
async function eigenCollectie(d, vers = false) {
  if (!vers && collectieCache && Date.now() - collectieCache.tijd < 10 * 60000) return collectieCache.lijst;
  collectieCache = { tijd: Date.now(), lijst: await d.collectie() };
  return collectieCache.lijst;
}

// Herkende platen in de Discogs-collectie zetten. Staat een plaat er al in (ook als
// andere persing van hetzelfde album), dan wordt dat exemplaar gebruikt, met zijn
// beoordeling en notitie. Daarna gaan eigen beoordelingen en notities naar Discogs.
async function synchroniseer(handmatig = false) {
  const d = discogs();
  if (!d || syncBezig || (!opslag.auto && !handmatig)) return;
  syncBezig = true;
  try {
    const toevoegen = teSynchroniseren(staat.platen);
    let collectie = null;
    if (toevoegen.length || !synchroniseer.gelezen || handmatig) {
      try {
        collectie = await eigenCollectie(d, handmatig);
        synchroniseer.gelezen = true;
      } catch (e) {
        meld(e.message);
        if (/token/i.test(e.message)) return;
      }
    }
    if (collectie) {
      const perExemplaar = new Map(collectie.map((e) => [e.instanceId, e]));
      const anders = staat.platen.filter((p) => {
        const ex = p.discogsInstanceId && perExemplaar.get(p.discogsInstanceId);
        return ex && neemOver(p, ex);
      });
      if (anders.length) await bewaarPlaten(anders);
    }
    const bezet = new Set(staat.platen.map((p) => p.discogsInstanceId).filter(Boolean));
    for (const p of toevoegen) {
      try {
        const ex = collectie && vindInCollectie(collectie, p, bezet);
        if (ex) {
          koppelExemplaar(p, ex);
        } else {
          const r = await d.voegToe(p.discogsId);
          p.discogsInstanceId = r.instanceId;
          p.discogsMapId = r.mapId;
          p.discogsDoorApp = r.nieuw;
          collectie?.push({ instanceId: r.instanceId, releaseId: p.discogsId, masterId: p.masterId ?? null, mapId: r.mapId, rating: 0, notitie: '' });
          // Een beoordeling of notitie die de plaat al had, gaat mee.
          if (p.rating || p.notitie) p.discogsTeSturen = { rating: !!p.rating, notitie: !!p.notitie };
        }
        bezet.add(p.discogsInstanceId);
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
  await stuurWijzigingen();
}

// Beoordelingen en notities die nog naar Discogs moeten.
let stuurBezig = false;
async function stuurWijzigingen() {
  const d = discogs();
  if (!d || stuurBezig) return;
  stuurBezig = true;
  try {
    // Wat tijdens het versturen nog gewijzigd is, gaat in een volgende ronde mee.
    let fout = false;
    for (let ronde = 0; ronde < 5 && !fout; ronde++) {
      const lijst = staat.platen.filter((x) => x.discogsTeSturen && x.discogsInstanceId);
      if (!lijst.length) break;
      for (const p of lijst) {
        try {
          if (p.discogsMapId == null) {
            const ex = (await d.inCollectie(p.discogsId)).find((r) => r.instance_id === p.discogsInstanceId);
            if (!ex) {
              delete p.discogsTeSturen;
              await bewaarPlaten([p]);
              continue;
            }
            p.discogsMapId = ex.folder_id;
          }
          const exemplaar = { mapId: p.discogsMapId, releaseId: p.discogsId, instanceId: p.discogsInstanceId };
          const wat = p.discogsTeSturen;
          if (wat.rating) await d.zetBeoordeling(exemplaar, p.rating ?? 0);
          if (wat.notitie) await d.zetNotitie(exemplaar, p.notitie ?? '');
          if (p.discogsTeSturen === wat) delete p.discogsTeSturen;
          const c = collectieCache?.lijst.find((e) => e.instanceId === p.discogsInstanceId);
          if (c) Object.assign(c, { rating: p.rating ?? 0, notitie: p.notitie ?? '' });
          await bewaarPlaten([p]);
        } catch (e) {
          meld(e.message);
          fout = true;
          break;
        }
      }
    }
  } finally {
    stuurBezig = false;
  }
}

// Een beoordeling of notitie wijzigen: eerst op de telefoon, dan naar Discogs.
async function wijzigBeoordeling(plaat, velden) {
  const wat = { ...(plaat.discogsTeSturen ?? {}) };
  if ('rating' in velden) wat.rating = true;
  if ('notitie' in velden) wat.notitie = true;
  Object.assign(plaat, velden);
  plaat.discogsTeSturen = wat;
  await bewaarPlaten([plaat]);
  stuurWijzigingen();
}

function verversSyncTeller() {
  const n = teSynchroniseren(staat.platen).length;
  const el = $('#syncTeller');
  el.hidden = n === 0 || !opslag.discogs;
  el.textContent = n;
}

// ---------- Schermen ----------
const actief = (naam) => $(`#${naam}`).classList.contains('actief');
// Bij welk tabblad een scherm hoort.
const TAB_VAN = { collectie: 'collectie', kast: 'kast', vak: 'kast', ontdek: 'ontdek', favorieten: 'favorieten' };

function toonScherm(naam) {
  const was = document.querySelector('.scherm.actief')?.id;
  document.body.dataset.scherm = naam;
  document.querySelectorAll('.scherm').forEach((s) => s.classList.toggle('actief', s.id === naam));
  for (const t of document.querySelectorAll('.tabs [data-tab]')) {
    if (t.dataset.tab === TAB_VAN[naam]) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  }
  $('#naarInstellingen').setAttribute('aria-pressed', String(naam === 'instellingen'));
  if (was !== naam) window.scrollTo(0, 0);
  if (naam !== 'vak') staat.plaatsen = null;
  renderScherm(naam);
  verversPlaatsBalk();
}

function renderScherm(naam) {
  if (naam === 'collectie') renderCollectie();
  if (naam === 'kast') renderKastScherm();
  if (naam === 'favorieten') renderFavorieten();
  if (naam === 'ontdek') renderOntdek();
  if (naam === 'vak') renderVak();
  if (naam === 'instellingen') renderInstellingen();
}

function verversOverzicht() {
  verversSyncTeller();
  verversEruit();
  verversDiscogsKnop();
  const naam = document.querySelector('.scherm.actief')?.id;
  if (naam === 'instellingen') renderStatistiek();
  else if (naam) renderScherm(naam);
}

// Wat er uit de kast is, in een balk boven de tabbalk: tik voor de plaat,
// of zet hem terug. Met meer dan één: een lijstje.
function verversEruit() {
  const eruit = staat.platen.filter((p) => p.eruit).sort((a, b) => b.eruit - a.eruit);
  const balk = $('#ligtOp');
  balk.hidden = !eruit.length;
  document.body.classList.toggle('met-ligtop', eruit.length > 0);
  if (!eruit.length) {
    balk.replaceChildren();
    return;
  }
  const p = eruit[0];
  const wat = maak('button', 'wat');
  const schijf = maak('span', 'schijfje');
  schijf.style.setProperty('--label', kaftKleur(p.artiest || p.id));
  const tekst = maak('span', 'tekst');
  tekst.append(maak('b', null, p.titel || p.gelezen?.titel || '?'), maak('span', null, wieWat(p).artiest));
  wat.append(schijf, tekst);
  wat.onclick = () => openPlaat(p);
  const delen = [wat];
  if (eruit.length > 1) {
    const meer = maak('button', 'meer', `+${eruit.length - 1}`);
    meer.setAttribute('aria-label', 'Alles wat uit de kast is');
    meer.onclick = () => toonBlad('Uit de kast', lijstVan(eruit, {
      knop: (q) => {
        const b = maak('button', 'rond terugknop');
        b.innerHTML = icoon('terug');
        b.setAttribute('aria-label', 'Terugzetten');
        b.onclick = (e) => { e.stopPropagation(); vraagTerugzetten(q); };
        return b;
      },
    }));
    delen.push(meer);
  }
  const terug = maak('button', 'knop hoofd');
  terug.innerHTML = `${icoon('terug')}<span>Terugzetten</span>`;
  terug.onclick = () => vraagTerugzetten(p);
  delen.push(terug);
  balk.replaceChildren(...delen);
}

function verversDiscogsKnop() {
  const knop = $('#discogsKnop');
  const gekoppeld = !alsArtifact() && !!opslag.discogs;
  knop.classList.toggle('aan', gekoppeld);
  $('#discogsLabel .extra').hidden = gekoppeld;
}

function naarDiscogs() {
  toonScherm('instellingen');
  const kaart = alsArtifact() ? $('.kaart.alleen-artifact') : $('#discogsKaart');
  kaart.scrollIntoView({ behavior: 'smooth', block: 'center' });
  kaart.classList.add('licht-op');
  setTimeout(() => kaart.classList.remove('licht-op'), 1600);
  if (!alsArtifact() && !opslag.discogs) $('#discogsToken').focus({ preventScroll: true });
}

// ---------- Foto van een vak ----------
let keten = Promise.resolve();

async function fotoGekozen(bestand, vak, modus = 'erbij') {
  if (!bestand) return;
  geluid.klik();
  const jpeg = await leesFotoBestand(bestand, soortVan(staat.kast, vak));
  return modus === 'vernieuw' ? vernieuwFoto(jpeg, vak) : verwerkRugFoto(jpeg, vak, modus);
}

// Een foto van een vak kiezen. Staat er al iets in het vak, dan eerst de vraag:
// het hele vak opnieuw (verhuisde en weggehaalde platen bijwerken) of een stuk erbij.
function startScan(vak) {
  const kies = (modus) => {
    staat.scanVak = vak;
    staat.scanModus = modus;
    // Meteen de foto kiezen: dat moet binnen deze tik gebeuren.
    $('#scanInvoer').click();
  };
  if (!platenInVak(staat.platen, vak).length) {
    kies('erbij');
    return;
  }
  const dlg = $('#bewerkDialoog');
  const knop = (naam, titel, uitleg, modus) => {
    const b = maak('button', 'bewerkknop');
    b.innerHTML = icoon(naam);
    const t = maak('span');
    t.append(maak('b', null, titel), maak('small', null, uitleg));
    b.append(t);
    b.onclick = () => { kies(modus); dlg.close(); };
    return b;
  };
  const lijst = maak('div', 'bewerklijst');
  if (platenInVak(staat.platen, vak).some((p) => p.fotoId && p.rugBox)) {
    lijst.append(keuzeKnop('raster', 'Ruggen opnieuw verdelen', 'Op de foto die er al is', () => kijkVakNa(vak, true).catch((e) => meld(e.message ?? String(e)))));
  }
  lijst.append(
    knop('hoes', 'Alleen foto vernieuwen', 'De platen en hun volgorde blijven zoals ze zijn', 'vernieuw'),
    knop('opnieuw', 'Hele vak opnieuw', 'Verplaatste en weggehaalde platen bijwerken', 'opnieuw'),
    knop('camera', 'Foto erbij', 'Het volgende stuk van dit vak', 'erbij'),
  );
  toonBlad(`${vakNaam(vak)}`, lijst);
}

async function verwerkRugFoto(jpeg, vak, modus = 'erbij') {
  const foto = { id: db.nieuwId(), soort: 'ruggen', vakId: vak, blob: jpeg.blob, breedte: jpeg.breedte, hoogte: jpeg.hoogte, datum: Date.now(), ruggen: [] };
  await bewaarFoto(foto);
  staat.fotoUrls.set(foto.id, URL.createObjectURL(jpeg.blob));
  staat.bezig.set(vak, foto.id);
  verversOverzicht();
  // De herkenning start meteen; het inpassen in het vak gaat op volgorde.
  const lezing = (async () => {
    // Eerst de randen in de foto zelf; dan leest het model per rug.
    const stroken = await voorbereidStroken(jpeg);
    if (stroken) foto.bereik = stroken.bereik;
    return leesRuggen(sleutels(), jpeg, opslag.niveau, stroken, soortVan(staat.kast, vak));
  })();
  lezing.catch(() => {});
  keten = keten.then(async () => {
    try {
      const ruggen = await lezing;
      let eerste = true;
      const verwerk = modus === 'opnieuw' ? verwerkOpnieuw : verwerkRuggen;
      const r = await verwerk({
        foto,
        ruggen,
        vakId: vak,
        platen: staat.platen,
        discogs: discogs(),
        nieuwId: db.nieuwId,
        formaat: soortVan(staat.kast, vak),
        bijVerhuizen: (info) => vraagVerhuizen(info, vak),
        bijVoortgang: (lijst) => {
          neemOp(lijst);
          // Zodra de ruggen bekend zijn: meteen naar de eerste nieuwe kaft.
          if (eerste) {
            eerste = false;
            staat.bezig.delete(vak);
            const eersteKaft = modus === 'opnieuw' ? platenInVak(staat.platen, vak)[0] : lijst[0];
            if (staat.vak === vak && eersteKaft) {
              staat.alleenOpen = false;
              staat.huidig = eersteKaft.id;
            }
          }
          verversOverzicht();
        },
      });
      staat.bezig.delete(vak);
      await bewaarFoto(foto);
      const nieuwe = r.nieuwe;
      await bewaarPlaten([...nieuwe, ...r.verhuisd, ...(r.bijgewerkt ?? []), ...(r.nietGezien ?? [])]);
      // Kort laten weten wat er verschoven is; alleen als er iets te melden valt.
      const delen = [];
      if (nieuwe.length && (r.verhuisd.length || r.nietGezien?.length || r.opPlek)) delen.push(`${nieuwe.length} nieuw`);
      if (r.opPlek) delen.push(`${r.opPlek} al aanwezig`);
      if (r.verhuisd.length) delen.push(`${r.verhuisd.length} verhuisd`);
      if (r.nietGezien?.length) delen.push(`${r.nietGezien.length} niet gezien`);
      if (delen.length) meld(delen.join(' · '), true);
      else if (!nieuwe.length && modus !== 'opnieuw') meld('Geen nieuwe platen op deze foto');
      if (nieuwe.some((p) => p.status !== 'herkend')) geluid.twijfel();
      else geluid.goed();
      synchroniseer();
    } catch (e) {
      staat.bezig.delete(vak);
      verversOverzicht();
      if (!e.geannuleerd) meld(e.message ?? String(e));
    }
  });
  return keten;
}

// De vingerafdruk van elke plaat in het vak: bewaard, of anders uit de vorige foto.
async function oudeRugBeelden(inVak) {
  const uit = new Map();
  const perFoto = new Map();
  for (const p of inVak) {
    if (p.rugBeeld) uit.set(p.id, p.rugBeeld);
    else if (p.fotoId && p.rugBox) perFoto.set(p.fotoId, [...(perFoto.get(p.fotoId) ?? []), p]);
  }
  for (const [id, platen] of perFoto) {
    const foto = await haalFoto(id);
    const eigen = platen.filter((p) => eigenRug(p, foto));
    if (!eigen.length) continue;
    const beelden = await rugBeelden(foto.blob, eigen.map((p) => p.rugBox), foto.bereik).catch(() => []);
    eigen.forEach((p, i) => { if (beelden[i]) uit.set(p.id, beelden[i]); });
  }
  return uit;
}

// Alleen de foto van een vak vernieuwen: de lijst blijft precies zoals hij is.
// Tot de gebruiker het voorstel goedkeurt, wordt er niets bewaard of veranderd.
function vernieuwFoto(jpeg, vak) {
  const foto = { id: db.nieuwId(), soort: 'ruggen', vakId: vak, blob: jpeg.blob, breedte: jpeg.breedte, hoogte: jpeg.hoogte, datum: Date.now(), ruggen: [] };
  keten = keten.then(async () => {
    staat.bezig.set(vak, foto.id);
    verversOverzicht();
    try {
      const stroken = await voorbereidStroken(jpeg);
      if (stroken) foto.bereik = stroken.bereik;
      const ruggen = await leesRuggen(sleutels(), jpeg, opslag.niveau, stroken, soortVan(staat.kast, vak));
      if (!ruggen.length) throw new Error('Geen ruggen gevonden op deze foto');
      const nieuweBeelden = await rugBeelden(jpeg.blob, ruggen, foto.bereik).catch(() => []);
      const oudeBeelden = await oudeRugBeelden(platenInVak(staat.platen, vak));
      staat.bezig.delete(vak);
      verversOverzicht();
      geluid.goed();
      const grenzen = await grenzenInFoto(jpeg.blob).catch(() => []);
      const keuze = await kijkNa({ platen: platenInVak(staat.platen, vak), ruggen, foto, vak, oudeBeelden, nieuweBeelden, grenzen, vragen: true });
      if (!keuze) return;
      const veranderd = await neemOverOpFoto(keuze, foto, ruggen);
      await bewaarPlaten(veranderd);
      if (staat.vak === vak && actief('vak')) renderPanorama();
      if (keuze.mist) vraagInvoegen(keuze.mist);
    } catch (e) {
      meld(e.message ?? String(e));
    } finally {
      staat.bezig.delete(vak);
      verversOverzicht();
    }
  });
  return keten;
}

// De nagekeken plekken bij de foto en de platen zetten, met van elke rug die
// zeker staat het beeld voor de volgende keer.
async function neemOverOpFoto({ regels, ankers }, foto, ruggen) {
  const veranderd = neemPlekken(regels, foto, ruggen, ankers);
  const zeker = veranderd.filter((p) => !p.plekOnzeker && !p.eruit);
  const beelden = await rugBeelden(foto.blob, zeker.map((p) => p.rugBox), foto.bereik).catch(() => []);
  zeker.forEach((p, i) => { if (beelden[i]) p.rugBeeld = beelden[i]; });
  await bewaarFoto(foto);
  return veranderd;
}

// Nakijken op de foto. De platen van de lijst worden precies over de foto verdeeld.
// De pijlen bladeren langs wat nog nagekeken moet worden. "Klopt" legt de plek van
// deze plaat vast en gaat naar de volgende; "Rug naar links" en "Rug naar rechts"
// verschuiven hem, en de rest schikt zich daaromheen.
// opnieuwBeginnen: eerder bevestigde plekken vergeten.
// Geeft { regels, ankers }, of null als de oude situatie moet blijven.
// vragen: pas na Overnemen verandert er iets; anders blijft elke bevestiging bewaard.
function kijkNa({ platen, ruggen, foto, vak, oudeBeelden, nieuweBeelden, grenzen, vragen, opnieuwBeginnen = false }) {
  return new Promise((klaar) => {
    const begin = stelVoor(platen, ruggen, { oudeBeelden, nieuweBeelden });
    const { meting } = begin;
    let ankers = ankersVan(begin.regels, opnieuwBeginnen);
    let regels = opMaat(begin.regels, ruggen, grenzen, ankers);
    const nagekeken = new Set();
    let huidig = null;
    let gekozen = false;
    const url = URL.createObjectURL(foto.blob);
    const dlg = $('#bewerkDialoog');
    const doos = maak('div', 'panorama voorstel');
    const naam = maak('p', 'voorstelnaam');
    const tel = maak('p', 'voorsteltel');
    const strook = new Panorama(doos, { bijSlepen: (x) => { huidig = dichtst(x); toon(); } });
    const opFoto = () => regels.filter((r) => r.box);
    const onzeker = () => opFoto().filter((r) => r.onzeker);
    const midden = (r) => (r.box.x_links + r.box.x_rechts) / 2;
    const dichtst = (x) => opFoto().reduce((p, r) => (Math.abs(midden(r) - x) < Math.abs(midden(p) - x) ? r : p)).plaat.id;
    const regel = () => regels.find((r) => r.plaat.id === huidig);
    const opnieuw = () => { regels = opMaat(begin.regels, ruggen, grenzen, ankers); };
    // De volgende (1) of vorige (-1) twijfel vanaf deze plaat, rondlopend. Is er geen
    // twijfel meer, dan gewoon de buurplaat.
    const volgende = (stap = 1) => {
      const rij = onzeker().length ? onzeker() : opFoto();
      const k = regels.findIndex((r) => r.plaat.id === huidig);
      const verder = rij.filter((r) => (regels.indexOf(r) - k) * stap > 0);
      const doel = stap > 0 ? verder[0] ?? rij[0] : verder[verder.length - 1] ?? rij[rij.length - 1];
      return doel?.plaat.id ?? huidig;
    };
    const klopt = maak('button', 'knop hoofd');
    klopt.textContent = 'Klopt';
    klopt.onclick = () => {
      ankers.set(huidig, vastOp(regel().box));
      nagekeken.add(huidig);
      geluid.klik();
      opnieuw();
      if (!onzeker().length) {
        geluid.goed();
        // Bij een foto die er al was, is nakijken alles: klaar en bewaren.
        if (!vragen) { dlg.close(); return; }
      }
      huidig = volgende();
      toon(true);
    };
    const blader = (stap, icoontje, label) => {
      const b = maak('button', 'rond');
      b.innerHTML = icoon(icoontje);
      b.setAttribute('aria-label', label);
      b.onclick = () => {
        huidig = volgende(stap);
        geluid.tik();
        toon(true);
      };
      return b;
    };
    const vorige = blader(-1, 'links', 'Vorige');
    const verder = blader(1, 'rechts', 'Volgende');
    const schuifKnop = (stap, tekst) => {
      const b = maak('button', 'knop', tekst);
      b.onclick = () => {
        const nieuw = verzet(regels, ankers, huidig, stap);
        if (!nieuw) return;
        ankers = nieuw;
        nagekeken.add(huidig);
        geluid.klik();
        opnieuw();
        toon(true);
      };
      return b;
    };
    const links = schuifKnop(-1, 'Rug naar links');
    const rechts = schuifKnop(1, 'Rug naar rechts');
    const schuifrij = maak('div', 'nakijkrij');
    schuifrij.append(links, rechts);
    const dubbel = maak('small', 'dubbel', 'Is dit één plaat?');
    // Staan er toch twee: bewaren wat er is, en dan de ontbrekende plaat invoegen.
    let mist = null;
    const nee = maak('button', 'knop');
    nee.textContent = 'Nee, er mist er een';
    nee.onclick = () => { mist = regel().plaat; gekozen = true; dlg.close(); };
    const nakijk = maak('div', 'nakijkrij');
    nakijk.append(vorige, klopt, verder);
    const over = maak('button', 'knop');
    over.onclick = () => { gekozen = true; dlg.close(); };

    function toon(schuif = false) {
      const r = regel();
      const open = onzeker().length;
      strook.toon({ id: foto.id, url, breedte: foto.breedte, hoogte: foto.hoogte, bereik: foto.bereik ?? null },
        opFoto().map((x) => ({ id: x.plaat.id, status: x.onzeker ? 'onzeker' : x.plaat.status, box: x.box })));
      strook.markeer(huidig);
      if (schuif) strook.centreer(midden(r), true);
      const p = r.plaat;
      naam.replaceChildren(maak('b', null, p.titel || p.gelezen?.titel || 'Onbekend'), maak('span', null, p.artiest || p.gelezen?.artiest || ''));
      const nr = onzeker().indexOf(r) + 1;
      const delen = [!open ? 'Alles nagekeken' : nr ? `${nr} van ${open} nakijken` : `${open} nakijken`];
      if (!platen.some((p) => p.fotoId === foto.id) && meting.gemeten) delen.push(`rugbeeld raak: ${meting.raak} van ${meting.gemeten}`);
      tel.textContent = delen.join(' · ');
      klopt.hidden = !open;
      const vraag = !!(r.dubbel && r.onzeker);
      dubbel.hidden = !vraag;
      nee.hidden = !vraag;
      klopt.textContent = vraag ? 'Ja, één plaat' : 'Klopt';
      const kan = (stap) => grenzen.length > 0 && !p.eruit && !!verzet(regels, ankers, huidig, stap);
      links.disabled = !kan(-1);
      rechts.disabled = !kan(1);
      over.className = open ? 'knop' : 'knop hoofd';
      over.textContent = !vragen ? 'Klaar' : open ? `Overnemen, ${open} later nakijken` : 'Overnemen';
    }

    if (!opFoto().length) {
      URL.revokeObjectURL(url);
      meld('Geen platen van dit vak op de foto gevonden');
      klaar(null);
      return;
    }
    const inhoud = maak('div', 'nakijken');
    inhoud.append(tel, doos, naam, dubbel, nakijk, nee, schuifrij, over);
    toonBlad(vakNaam(vak), inhoud);
    huidig = (onzeker()[0] ?? opFoto()[0]).plaat.id;
    toon(true);
    dlg.addEventListener('close', () => {
      URL.revokeObjectURL(url);
      // Een nieuwe foto alleen na Overnemen; bij de bestaande foto blijft wat is nagekeken.
      klaar(gekozen || (!vragen && nagekeken.size) ? { regels, ankers, mist } : null);
    }, { once: true });
  });
}

// Aan welke kant van deze plaat ontbreekt er een? Daarna meteen de hoesfoto.
function vraagInvoegen(p) {
  const lijst = maak('div', 'bewerklijst');
  lijst.append(
    keuzeKnop('links', 'Links ervan', 'Met een foto van de hoes', () => voegPlaatIn(p, 'voor')),
    keuzeKnop('rechts', 'Rechts ervan', 'Met een foto van de hoes', () => voegPlaatIn(p, 'na')),
  );
  toonBlad(`Waar mist er een? · ${p.titel || p.gelezen?.titel || 'Onbekend'}`, lijst);
}

// Het bestand is weg, maar staat de foto nog in beeld, dan is hij daaruit te redden.
async function redFoto(foto) {
  const { img } = panorama;
  if (panorama.fotoId !== foto.id || !img.complete || !img.naturalWidth) return;
  const c = maak('canvas');
  c.width = foto.breedte;
  c.height = foto.hoogte;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
  if (!blob) return;
  foto.blob = blob;
  delete foto.stuk;
  await bewaarFoto(foto);
}

// De ruggen op de foto die er al is nakijken, of (vragen) eerst opnieuw verdelen.
async function kijkVakNa(vak, vragen = false) {
  const inVak = platenInVak(staat.platen, vak);
  const fotoId = inVak.find((p) => p.plekOnzeker && !vragen)?.fotoId ?? hoofdFoto(inVak);
  const foto = fotoId ? await haalFoto(fotoId) : null;
  if (!foto?.ruggen?.length) {
    meld('De foto staat niet op dit apparaat');
    return;
  }
  if (foto.stuk) await redFoto(foto);
  // Zonder leesbare foto valt er niets na te kijken: dan liever stoppen dan gokken.
  const grenzen = await grenzenInFoto(foto.blob).catch(() => []);
  if (!grenzen.length) {
    meld('Deze foto is niet meer te lezen. Kies Foto, Alleen foto vernieuwen');
    return;
  }
  // Een plaat zonder plek hoort er ook bij, als het vak maar één foto heeft.
  const eenFoto = inVak.every((p) => !p.rugBox || p.fotoId === fotoId);
  const platen = inVak.filter((p) => p.fotoId === fotoId || (eenFoto && !p.rugBox));
  const { ruggen } = foto;
  const nieuweBeelden = await rugBeelden(foto.blob, ruggen, foto.bereik).catch(() => []);
  const oudeBeelden = new Map(platen.filter((p) => p.rugBeeld).map((p) => [p.id, p.rugBeeld]));
  const keuze = await kijkNa({ platen, ruggen, foto, vak, oudeBeelden, nieuweBeelden, grenzen, vragen, opnieuwBeginnen: vragen });
  if (!keuze) return;
  await bewaarPlaten(await neemOverOpFoto(keuze, foto, ruggen));
  if (staat.vak === vak && actief('vak')) renderPanorama();
  if (keuze.mist) vraagInvoegen(keuze.mist);
}

// Staan platen van deze foto al in een ander vak? Dan kiest de gebruiker of ze
// verhuizen of blijven staan. Het blad sluiten zonder keuze stopt de hele scan.
function vraagVerhuizen({ aantal, vanVakken }, vak) {
  return new Promise((klaar, mislukt) => {
    const dlg = $('#bewerkDialoog');
    let gekozen = false;
    const kies = (waarde) => () => {
      gekozen = true;
      klaar(waarde);
    };
    const van = vanVakken.map(vakNaam).join(', ');
    const lijst = maak('div', 'bewerklijst');
    lijst.append(
      keuzeKnop('verplaats', 'Verhuizen', `Van ${van} naar ${vakNaam(vak)}`, kies(true)),
      keuzeKnop('plus', 'Laten staan', 'Hier komen ze erbij als nieuwe platen (dubbel)', kies(false)),
    );
    toonBlad(`${aantal} ${aantal === 1 ? 'plaat staat' : 'platen staan'} al in een ander vak`, lijst);
    dlg.addEventListener('close', () => {
      if (!gekozen) mislukt(Object.assign(new Error('Geannuleerd'), { geannuleerd: true }));
    }, { once: true });
  });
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
  // Meteen de nieuwe hoes en de bezig-band tonen, ook als het venster open staat.
  if ($('#plaatDialoog').open) openPlaat(plaat);
  try {
    const formaat = formaatVan(plaat, staat.kast);
    const gelezen = await leesHoes(sleutels(), jpeg, opslag.niveau, formaat);
    const vorigeId = plaat.discogsId;
    const vorigeInstance = plaat.discogsInstanceId;
    await identificeer(plaat, { ...gelezen, formaat, tekst: `${gelezen.artiest} ${gelezen.titel}`, leesbaarheid: gelezen.zekerheid === 'laag' ? 'matig' : 'goed' }, discogs());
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
  const { verwijder, overgedragen } = opruimLijst(
    [{ ...plaat, discogsId: vorigeId, discogsInstanceId: vorigeInstance }],
    staat.platen.filter((q) => q.id !== plaat.id),
  );
  if (overgedragen.length) bewaarPlaten(overgedragen);
  if (discogs()) {
    for (const x of verwijder) discogs().verwijder(x.releaseId, x.instanceId).catch((e) => meld(e.message));
  }
  plaat.discogsInstanceId = null;
  plaat.discogsDoorApp = false;
}

// ---------- Het vak: de foto als strook en de platenbak ----------
const STATUS_TEKST = { herkend: 'Herkend', twijfel: 'Twijfel', onbekend: 'Onbekend', bezig: 'Bezig…' };
let bak = null;
let panorama = null;

function openVak(id, plaatId = null) {
  staat.vak = id;
  staat.alleenOpen = false;
  staat.behoud.clear();
  staat.huidig = plaatId;
  // Sleutel weg, zodat de kaften van het vorige vak zeker verdwijnen (ook als dit vak leeg is).
  staat.bakSleutel = null;
  toonScherm('vak');
}

function zichtbareKaften() {
  const lijst = kaftenInVak(staat.platen, staat.vak, staat.alleenOpen, staat.behoud);
  return staat.plaatsen ? lijst.filter((p) => p.id !== staat.plaatsen) : lijst;
}

// De platenbak vult precies wat er onder de kop en boven de plekkaart en de tabbalk
// overblijft, zodat je in het vak niet hoeft te scrollen, wat de kop ook doet
// (een lange naam, een tweede regel) en op welk toestel je zit.
function pasBakAan() {
  if (!actief('vak')) return;
  const bak = $('#bak');
  if (!bak || !bak.offsetParent) return;
  const kaart = $('#plekKaart');
  const kaartHoogte = kaart.hidden ? 0 : kaart.offsetHeight + 4;
  const top = bak.getBoundingClientRect().top + scrollY;
  const vrij = innerHeight - top - kaartHoogte - $('.tabs').offsetHeight - 10;
  $('#vak').style.setProperty('--bakh', `${Math.round(Math.max(190, Math.min(480, vrij)))}px`);
}

let bakPlan = 0;
function planBakAan() {
  cancelAnimationFrame(bakPlan);
  bakPlan = requestAnimationFrame(pasBakAan);
}

function renderVak() {
  const id = staat.vak;
  if (!id) return;
  planBakAan();
  const t = telling(staat.platen, id);
  $('#vakTitel').textContent = vakNaam(id);
  const weg = staat.platen.filter((p) => p.vakId === id && p.nietGezien).length;
  $('#vakSub').textContent = [t.totaal ? `${t.totaal} ${t.totaal === 1 ? 'plaat' : 'platen'}` : 'Nog leeg', weg ? `${weg} niet gezien` : ''].filter(Boolean).join(' · ');
  $('#telGoed').textContent = t.herkend;
  $('#telOpen').textContent = t.twijfel + t.onbekend;
  $('#filterOpen').classList.toggle('aan', staat.alleenOpen);
  const naKijken = platenInVak(staat.platen, id).filter((p) => p.plekOnzeker).length;
  $('#nakijkKnop').hidden = !naKijken;
  $('#telNakijken').textContent = naKijken;
  $('#vakStand').classList.toggle('leeg', t.totaal === 0);

  const bezigFoto = staat.bezig.get(id);
  $('#bezig').hidden = !bezigFoto;
  if (bezigFoto) $('#bezig img').src = staat.fotoUrls.get(bezigFoto) ?? '';

  // Wat tijdens het filteren herkend wordt, blijft staan; het filter loslaten ruimt het op.
  // Dat zijn de kaften die al in beeld stonden en niet meer open zijn.
  if (staat.alleenOpen) {
    for (const pid of (staat.bakSleutel ?? '').split(',')) {
      const p = staat.perId.get(pid);
      if (p && p.status !== 'twijfel' && p.status !== 'onbekend') staat.behoud.add(pid);
    }
  }
  const lijst = zichtbareKaften();
  staat.lijst = lijst;
  $('#leegVak').hidden = !(t.totaal === 0 && !bezigFoto);
  $('#plekKaart').hidden = lijst.length === 0;
  renderBak(lijst);
  renderPanorama();
  toonHuidig();
  verversPlaatsBalk();
}

function renderBak(lijst) {
  const sleutel = lijst.map((p) => p.id).join(',');
  if (!lijst.some((p) => p.id === staat.huidig)) staat.huidig = lijst[0]?.id ?? null;
  const i = Math.max(0, lijst.findIndex((p) => p.id === staat.huidig));
  if (staat.bakSleutel !== sleutel) {
    staat.bakSleutel = sleutel;
    bak.zet(lijst.map((p, n) => maakKaft(p, n)), i);
    return;
  }
  bak.kaften.forEach((k, n) => vulKaft(k, lijst[n]));
  // Ergens anders een andere plaat gekozen: erheen bladeren.
  if (bak.index !== i) bak.ga(i);
}

function gemaaktVoor(p) {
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
    gemaakt.append(maak('span', 't', titel), maak('span', 'a', artiest));
  }
  return gemaakt;
}

// De hoes van een plaat: eigen foto, Discogs-hoes of een gemaakte.
function hoesVan(p) {
  const hoes = maak('div', 'hoes');
  hoes.append(gemaaktVoor(p));
  if (p.hoes || p.hoesFotoId) {
    const img = maak('img');
    img.alt = '';
    img.loading = 'lazy';
    img.draggable = false;
    img.onerror = () => img.remove();
    if (p.hoes) img.src = p.hoes;
    else fotoUrl(p.hoesFotoId).then((u) => { if (u) img.src = u; });
    hoes.append(img);
  }
  if (p.nietGezien) hoes.append(maak('span', 'badge weg', 'Niet gezien'));
  else if (p.eruit) hoes.append(maak('span', 'badge eruit', 'Uit de kast'));
  else if (p.status !== 'herkend') hoes.append(maak('span', `badge ${p.status}`, STATUS_TEKST[p.status] ?? ''));
  return hoes;
}

function maakKaft(p, i) {
  const k = maak('article');
  k.dataset.i = i;
  k.dataset.id = p.id;
  vulKaft(k, p);
  return k;
}

function vulKaft(k, p) {
  if (!p) return;
  const handtekening = [p.status, p.titel, p.artiest, p.hoes, p.hoesFotoId, p.rugTekst, !!p.eruit].join('|');
  k.className = `kaft ${p.status}${p.eruit ? ' eruit' : ''}${k.classList.contains('vooraan') ? ' vooraan' : ''}`;
  if (k.dataset.h === handtekening) return;
  k.dataset.h = handtekening;
  const hoes = hoesVan(p);
  hoes.setAttribute('aria-label', [p.artiest, p.titel].filter(Boolean).join(' – ') || 'Onbekende plaat');
  k.replaceChildren(hoes);
}

// De bak meldt een andere kaft vooraan.
function bijWissel(i) {
  const p = staat.lijst?.[i];
  if (!p || p.id === staat.huidig) return;
  staat.huidig = p.id;
  geluid.tik();
  toonHuidig();
  if (p.rugBox && panorama.fotoId !== p.fotoId) renderPanorama();
}

const middenVan = (p) => (p?.rugBox ? (p.rugBox.x_links + p.rugBox.x_rechts) / 2 : null);

// Tijdens het bladeren schuift de foto mee, ook tussen twee ruggen in.
function bijPositie(f) {
  const lijst = staat.lijst ?? [];
  if (!lijst.length || $('#panorama').hidden) return;
  const i = Math.max(0, Math.min(lijst.length - 1, Math.floor(f)));
  const a = lijst[i];
  const b = lijst[Math.min(lijst.length - 1, i + 1)];
  const op = (p) => p?.fotoId === panorama.fotoId && p.rugBox;
  if (!op(a) && !op(b)) return;
  const t = Math.max(0, Math.min(1, f - i));
  const x = op(a) && op(b) ? middenVan(a) * (1 - t) + middenVan(b) * t : middenVan(op(a) ? a : b);
  panorama.centreer(x);
}

// Slepen over de foto: de bak bladert mee, met de positie binnen de rug als breuk.
function bijSlepenFoto(x) {
  const lijst = staat.lijst ?? [];
  const opFoto = [];
  lijst.forEach((p, n) => { if (p.fotoId === panorama.fotoId && p.rugBox) opFoto.push({ n, box: p.rugBox }); });
  if (!opFoto.length) return;
  const k = plekOpFoto(opFoto.map((o) => o.box), x);
  const dichtst = Math.max(0, Math.min(opFoto.length - 1, Math.round(k)));
  bak.zetPositie(opFoto[dichtst].n + (k - dichtst));
}

function bijLosFoto() {
  bak.ga(bak.index);
}

async function fotoMeta(fotoId) {
  if (!staat.fotoMeta.has(fotoId)) {
    const foto = await haalFoto(fotoId);
    if (!foto) return null;
    if (!staat.fotoUrls.has(fotoId)) staat.fotoUrls.set(fotoId, URL.createObjectURL(foto.blob));
    staat.fotoMeta.set(fotoId, { id: fotoId, url: staat.fotoUrls.get(fotoId), breedte: foto.breedte, hoogte: foto.hoogte, bereik: foto.bereik ?? null });
  }
  return staat.fotoMeta.get(fotoId);
}

async function renderPanorama() {
  const doos = $('#panorama');
  const p = staat.perId.get(staat.huidig);
  const inVak = platenInVak(staat.platen, staat.vak);
  // Een plaat die (nog) geen plek op de foto heeft: de foto van het vak zonder markering.
  const fotoId = p?.rugBox ? p.fotoId : inVak.some((x) => x.fotoId === panorama.fotoId && x.rugBox) ? panorama.fotoId : hoofdFoto(inVak);
  if (!p || !fotoId) {
    doos.hidden = true;
    return;
  }
  const meta = await fotoMeta(fotoId);
  if (!meta || staat.huidig !== p.id || !actief('vak')) return;
  doos.hidden = false;
  const ruggen = inVak
    .filter((x) => x.fotoId === fotoId && x.rugBox)
    .map((x) => ({ id: x.id, status: `${x.status}${x.eruit ? ' eruit' : ''}${x.plekOnzeker ? ' onzeker' : ''}`, box: x.rugBox }));
  panorama.toon(meta, ruggen);
  panorama.markeer(staat.huidig);
  bijPositie(bak.f);
}

function toonHuidig() {
  const lijst = staat.lijst ?? [];
  const i = lijst.findIndex((p) => p.id === staat.huidig);
  const p = lijst[i];
  if (panorama?.ruggen) panorama.markeer(staat.huidig);
  renderPlekKaart(p, i, lijst.length);
}

function renderPlekKaart(p, i, aantal) {
  const kaart = $('#plekKaart');
  if (!p) {
    kaart.replaceChildren();
    return;
  }
  const { index, totaal } = plekInVak(p, staat.platen);
  const boven = maak('div', 'boven');
  boven.append(maak('span', `stip ${p.status}`), maak('span', null, `Plek ${index + 1} van ${totaal} · ${p.eruit ? 'Uit de kast' : STATUS_TEKST[p.status] ?? ''}`));
  if (p.gedraaid) boven.append(maak('span', null, `· ${p.gedraaid}× gedraaid`));
  if (staat.alleenOpen) boven.append(maak('span', null, `· ${i + 1}/${aantal} open`));
  if (p.favoriet) boven.append(maak('span', 'favstip', '♥'));
  if (p.weg) boven.append(maak('span', 'wegstip', 'Weg'));

  const tekst = maak('div', 'hoofd');
  tekst.append(maak('h3', null, p.titel || p.gelezen?.titel || (p.status === 'bezig' ? '…' : 'Onbekende plaat')));
  tekst.append(maak('div', 'wie', [p.artiest || p.gelezen?.artiest, p.jaar, p.label].filter(Boolean).join(' · ') || p.rugTekst || ''));
  const open = p.status === 'twijfel' || p.status === 'onbekend';
  if (!open && p.status !== 'bezig') tekst.append(sterrenRij(p, { klein: true }));

  const acties = maak('div', 'acties');
  const details = maak('button', 'knop');
  details.innerHTML = open && !p.eruit ? `${icoon('pen')}Invullen` : `${icoon('info')}Details`;
  details.onclick = () => openPlaat(p);
  acties.append(hoofdKnop(p), details);
  if (kanLuisteren(p) && !open) acties.append(luisterKnop(p, { wacht: 500 }));
  kaart.replaceChildren(boven, tekst, acties);
}

// De hoofdactie bij een plaat, overal dezelfde: terugzetten als hij uit de kast
// is, een hoesfoto als hij niet herkend is, en anders draaien.
function hoofdKnop(p, voor = null) {
  const b = maak('button', 'knop hoofd');
  const open = p.status === 'twijfel' || p.status === 'onbekend';
  let actie;
  if (p.eruit) {
    b.innerHTML = `${icoon('terug')}Terugzetten`;
    actie = () => vraagTerugzetten(p);
  } else if (open) {
    b.innerHTML = `${icoon('hoes')}Hoes`;
    actie = () => vraagHoes(p);
  } else {
    b.innerHTML = `${icoon('speel')}Draaien`;
    actie = () => draaiPlaat(p);
  }
  b.onclick = () => {
    voor?.();
    actie();
  };
  return b;
}

// ---------- Markeren: sterren, favoriet en weg ----------
// Sterren: tik dezelfde ster nog eens om te wissen. Ze gaan ook naar Discogs.
function sterrenRij(p, { klein = false, na = null } = {}) {
  const rij = maak('div', `sterren${klein ? ' klein' : ''}`);
  rij.setAttribute('role', 'group');
  rij.setAttribute('aria-label', 'Sterren');
  const toon = () => {
    for (const [i, b] of [...rij.children].entries()) {
      b.classList.toggle('aan', i < (p.rating ?? 0));
      b.setAttribute('aria-pressed', String(i + 1 === p.rating));
    }
  };
  for (let n = 1; n <= 5; n++) {
    const b = maak('button', 'ster', '★');
    b.type = 'button';
    b.setAttribute('aria-label', `${n} ${n === 1 ? 'ster' : 'sterren'}`);
    b.onclick = async (e) => {
      e.stopPropagation();
      const nieuw = p.rating === n ? 0 : n;
      geluid.goed?.();
      const klaar = wijzigBeoordeling(p, { rating: nieuw });
      toon();
      na?.(nieuw);
      await klaar;
    };
    rij.append(b);
  }
  toon();
  return rij;
}

function hartKnop(p) {
  const knop = maak('button', 'hart');
  knop.type = 'button';
  const toon = () => {
    knop.classList.toggle('aan', !!p.favoriet);
    knop.innerHTML = icoon(p.favoriet ? 'hartvol' : 'hart');
    knop.setAttribute('aria-label', p.favoriet ? 'Uit favorieten' : 'Favoriet');
    knop.setAttribute('aria-pressed', String(!!p.favoriet));
  };
  toon();
  knop.onclick = (e) => {
    e.stopPropagation();
    p.favoriet = !p.favoriet;
    if (p.favoriet) geluid.goed();
    toon();
    bewaarPlaten([p]);
  };
  return knop;
}

// Weg: mag de deur uit. Een label; verwijderen uit de app staat in het ⋯-menu.
function wegKnop(p) {
  const knop = maak('button', 'wegknop');
  knop.type = 'button';
  knop.innerHTML = `${icoon('label')}<span>Weg</span>`;
  const toon = () => {
    knop.classList.toggle('aan', !!p.weg);
    knop.setAttribute('aria-pressed', String(!!p.weg));
  };
  toon();
  knop.onclick = (e) => {
    e.stopPropagation();
    zetWeg(p, !p.weg);
    if (p.weg) geluid.twijfel();
    else geluid.klik();
    toon();
    bewaarPlaten([p]);
  };
  return knop;
}

// De drie markeringen samen, overal in dezelfde volgorde.
function markeerRij(p, opties = {}) {
  const rij = maak('div', 'markeer');
  rij.append(sterrenRij(p, opties), maak('span', 'scheid'), hartKnop(p), wegKnop(p));
  return rij;
}

// Terug van Spotify: meteen sterren geven. Een ster kiezen sluit het blad.
function vraagSterren(p) {
  const doos = maak('div', 'sterblad');
  const kop = maak('div', 'sterkop');
  const tekst = maak('div');
  tekst.append(maak('span', 'wie', [wieWat(p).artiest, p.jaar].filter(Boolean).join(' · ')));
  kop.append(minihoes(p), tekst);
  doos.append(kop, markeerRij(p, { na: () => setTimeout(() => $('#bewerkDialoog').close(), 450) }));
  toonBlad(wieWat(p).titel || 'Plaat', doos);
}

function toonBlad(titel, inhoud) {
  const dlg = $('#bewerkDialoog');
  const sluit = maak('button', 'sluiten');
  sluit.innerHTML = icoon('sluit');
  sluit.setAttribute('aria-label', 'Sluiten');
  sluit.onclick = () => dlg.close();
  $('.inhoud', dlg).replaceChildren(sluit, maak('h2', null, titel), inhoud);
  if (!dlg.open) dlg.showModal();
  // Niet meteen een rand om het kruisje: dat lijkt op een keuze.
  if (document.activeElement === sluit) sluit.blur();
}

function keuzeKnop(naam, titel, uitleg, actie, klasse = '') {
  const b = maak('button', `bewerkknop ${klasse}`);
  b.innerHTML = icoon(naam);
  const t = maak('span');
  t.append(maak('b', null, titel));
  if (uitleg) t.append(maak('small', null, uitleg));
  b.append(t);
  b.onclick = () => { $('#bewerkDialoog').close(); actie(); };
  return b;
}

// Draaien, verplaatsen, samenvoegen met de buurman (voor een rug die in tweeën
// is gezien) of verwijderen.
function openBewerk(p) {
  const dlg = $('#bewerkDialoog');
  const inVak = platenInVak(staat.platen, p.vakId);
  const i = inVak.findIndex((x) => x.id === p.id);
  const lijst = maak('div', 'bewerklijst');
  lijst.append(keuzeKnop('hoes', 'Hoesfoto', 'Om de plaat te laten herkennen', () => vraagHoes(p)));
  lijst.append(keuzeKnop('verplaats', 'Verplaatsen', 'Naar een andere plek in de kast', () => kiesNieuwePlek(p)));
  if (i >= 0 && inVak.length > 1) {
    const schuif = maak('div', 'schuifrij');
    for (const [richting, naam, tekst] of [[-1, 'links', 'Plek naar links'], [1, 'rechts', 'Plek naar rechts']]) {
      const b = maak('button', 'knop');
      b.innerHTML = richting < 0 ? `${icoon(naam)}${tekst}` : `${tekst}${icoon(naam)}`;
      b.disabled = !inVak[i + richting];
      b.onclick = async () => {
        dlg.close();
        await bewaarPlaten(verschuif(staat.platen, p, richting));
      };
      schuif.append(b);
    }
    lijst.append(schuif);
  }
  const buur = (q, richting) => {
    const b = maak('button', 'bewerkknop');
    b.innerHTML = icoon('samen');
    const tekst = maak('span');
    tekst.append(maak('b', null, richting < 0 ? 'Samenvoegen met vorige' : 'Samenvoegen met volgende'));
    tekst.append(maak('small', null, `Plek ${i + 1 + richting} · ${q.titel || q.gelezen?.titel || q.rugTekst || STATUS_TEKST[q.status]}`));
    const hoesje = maak('span', 'hoesje');
    if (q.hoes) hoesje.style.backgroundImage = `url("${q.hoes}")`;
    else hoesje.style.backgroundColor = kaftKleur(q.artiest || q.rugTekst || q.id);
    b.append(tekst, hoesje);
    b.onclick = async () => {
      dlg.close();
      await samenvoegen(p, q);
    };
    return b;
  };
  if (i >= 0 && inVak[i - 1]) lijst.append(buur(inVak[i - 1], -1));
  if (i >= 0 && inVak[i + 1]) lijst.append(buur(inVak[i + 1], 1));
  lijst.append(keuzeKnop('plus', 'Plaat ervoor invoegen', 'Met een foto van de hoes', () => voegPlaatIn(p, 'voor')));
  lijst.append(keuzeKnop('plus', 'Plaat erna invoegen', '', () => voegPlaatIn(p, 'na')));
  lijst.append(keuzeKnop('weg', 'Verwijderen', '', () => verwijderMetBuur(p), 'gevaar'));
  toonBlad(p.titel || p.gelezen?.titel || (i >= 0 ? `Plek ${i + 1}` : 'Plaat'), lijst);
}

// Een lege plaat naast deze zetten en meteen de hoesfoto vragen, om hem te laten
// herkennen. De fotokeuze moet binnen de tik zelf opengaan, dus voordat er iets
// wordt afgewacht. Annuleer je de foto, dan blijft de lege plaat open om in te vullen.
async function voegPlaatIn(naast, kant) {
  const { nieuw, veranderd } = voegLegeIn(staat.platen, naast.vakId, naast.id, kant, db.nieuwId());
  // Hij krijgt een smal stukje foto tussen zijn buren. Geen nakijklabel: je weet zelf
  // waar je hem zette, en Ruggen opnieuw verdelen geeft hem later een eigen rug.
  neemOp([nieuw]);
  staat.alleenOpen = false;
  staat.huidig = nieuw.id;
  staat.bakSleutel = null;
  vraagHoes(nieuw);
  geluid.goed();
  await bewaarPlaten(veranderd);
  openPlaat(nieuw);
}

// ---------- Draaien, terugzetten en verplaatsen ----------
async function draaiPlaat(p) {
  if (inStapels(p.id)) p.ontdekt = Date.now();
  draai(p);
  geluid.goed();
  await bewaarPlaten([p]);
}

// ---------- Digitaal draaien ----------
const MAAND = 30 * 24 * 3600 * 1000;
const wieWat = (p) => ({ artiest: p.artiest || p.gelezen?.artiest || '', titel: p.titel || p.gelezen?.titel || '', jaar: p.jaar });
const kanLuisteren = (p) => p.status !== 'bezig' && !!wieWat(p).titel && !!wieWat(p).artiest;

// Waar de plaat digitaal staat: { album } op Spotify, of { album: null, elders }.
// Wordt bij de plaat bewaard; niet gevonden wordt na een maand opnieuw gezocht.
const luisterZoekt = new Map();
function vindLuister(p) {
  const s = p.spotify;
  if (s?.album || s?.zelf) return Promise.resolve(s);
  if (s && Date.now() - (s.gekeken ?? 0) < MAAND) return Promise.resolve(s);
  const sp = spotify();
  if (!sp?.gekoppeld || !kanLuisteren(p)) return Promise.resolve(null);
  if (!luisterZoekt.has(p.id)) {
    luisterZoekt.set(p.id, (async () => {
      const ww = wieWat(p);
      let album;
      try {
        album = await sp.vindAlbum(ww);
      } catch {
        return null;
      }
      let uit;
      if (album) uit = { album: album.id, gekeken: Date.now() };
      else {
        let elders = [];
        try {
          elders = await zoekElders(ww);
        } catch {
          // Apple niet bereikbaar: dan alleen de zoeklinks.
        }
        uit = { album: null, elders, gekeken: Date.now() };
      }
      p.spotify = uit;
      bewaarPlaten([p]);
      return uit;
    })().finally(() => luisterZoekt.delete(p.id)));
  }
  return luisterZoekt.get(p.id);
}

// Terug in de app na Spotify. Was het album nog niet bekend: het blad om de
// albumlink te plakken. Anders, na echt luisteren: sterren geven.
let luisterTerug = null;
let luisterde = null;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const zoeken = luisterTerug;
  const geluisterd = luisterde;
  luisterTerug = null;
  luisterde = null;
  const p = zoeken?.p ?? geluisterd?.p;
  if (!p || $('#bewerkDialoog').open) return;
  const wat = naTerugkomst(p, { zocht: zoeken?.tijd, luisterde: geluisterd?.tijd });
  if (wat === 'album') {
    p.spotifyGevraagd = Date.now();
    bewaarPlaten([p]);
    kiesSpotifyAlbum(p);
  } else if (wat === 'sterren') vraagSterren(p);
});

function telDigitaal(p) {
  if (draaiDigitaal(p)) bewaarPlaten([p]);
}

// De groene knop: opent het album in Spotify. Niet op Spotify: een blad met andere diensten.
function luisterKnop(p, { wacht = 0 } = {}) {
  const a = maak('a', 'rond digitaal');
  a.innerHTML = icoon('luister');
  a.target = '_blank';
  a.rel = 'noopener';
  a.href = zoekLink(wieWat(p).artiest, wieWat(p).titel);
  a.setAttribute('aria-label', 'Digitaal draaien');
  const zet = (s) => {
    if (!s) return;
    a.classList.toggle('elders', !s.album);
    if (s.album) a.href = albumLink(s.album);
  };
  a.onclick = (e) => {
    if (a.classList.contains('elders')) {
      e.preventDefault();
      toonElders(p);
      return;
    }
    telDigitaal(p);
    luisterde = { p, tijd: Date.now() };
    // Via de zoekfunctie van Spotify: bij terugkomen meteen de link laten plakken.
    if (!p.spotify?.album) luisterTerug = { p, tijd: Date.now() };
  };
  if (p.spotify) zet(p.spotify);
  if (spotifyGekoppeld() && !p.spotify?.album) {
    setTimeout(() => {
      if (!a.isConnected) return;
      vindLuister(p).then(zet);
    }, wacht);
  }
  return a;
}

function dienstLink(p, naam, url) {
  const a = maak('a', 'dienst', naam);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.onclick = () => {
    telDigitaal(p);
    luisterde = { p, tijd: Date.now() };
    $('#bewerkDialoog').close();
  };
  return a;
}

// Niet op Spotify: Apple Music, de YouTube-video's van Discogs en zoeklinks.
async function toonElders(p) {
  const { artiest, titel } = wieWat(p);
  const doos = maak('div', 'diensten');
  for (const l of p.spotify?.elders ?? []) doos.append(dienstLink(p, DIENSTEN[l.dienst] ?? l.dienst, l.url));
  const zoek = maak('div', 'diensten zoeken');
  for (const l of zoekLinks(artiest, titel)) zoek.append(dienstLink(p, DIENSTEN[l.dienst], l.url));
  const inhoud = maak('div');
  inhoud.append(doos);
  const kies = maak('button', 'knop', 'Zelf kiezen op Spotify');
  kies.onclick = () => kiesSpotifyAlbum(p);
  zoek.append(kies);
  inhoud.append(zoek);
  toonBlad(titel || 'Luisteren', inhoud);
  const d = discogs();
  if (!d || !p.discogsId) return;
  try {
    const r = await haalInfo(`r${p.discogsId}`, () => d.release(p.discogsId));
    for (const [n, url] of videosVan(r).slice(0, 3).entries()) doos.append(dienstLink(p, n ? `YouTube ${n + 1}` : 'YouTube', url));
  } catch {
    // Geen video's: niet erg.
  }
}

// Het album op Spotify zelf kiezen: een gedeelde link plakken (werkt altijd), of
// uit de zoekresultaten (met koppeling). Fouten staan in het blad zelf: een
// melding valt achter de plaatkaart.
async function zetSpotifyAlbum(p, id) {
  p.spotify = { album: id, handmatig: true, gekeken: Date.now() };
  $('#bewerkDialoog').close();
  geluid.goed();
  await bewaarPlaten([p]);
  if ($('#plaatDialoog').open) openPlaat(p);
  if (staat.huidig === p.id) toonHuidig();
}

async function kiesSpotifyAlbum(p) {
  const { artiest, titel } = wieWat(p);
  const inhoud = maak('div');
  const plak = maak('div', 'plakrij');
  const veld = maak('input', 'plakveld');
  veld.type = 'url';
  veld.placeholder = 'open.spotify.com/album/…';
  veld.setAttribute('aria-label', 'Spotify-link van het album');
  const neem = (tekst) => {
    const id = spotifyIdVan(tekst);
    veld.classList.toggle('fout', !!tekst && !id);
    if (id) zetSpotifyAlbum(p, id);
  };
  veld.oninput = () => neem(veld.value);
  plak.append(veld);
  if (navigator.clipboard?.readText) {
    const knop = maak('button', 'knop hoofd', 'Plakken');
    knop.onclick = async () => {
      try {
        const tekst = await navigator.clipboard.readText();
        veld.value = tekst;
        neem(tekst);
      } catch {
        veld.focus();
      }
    };
    plak.append(knop);
  }
  const open = maak('a', 'dienst', 'Zoeken in Spotify');
  open.href = zoekLink(artiest, titel);
  open.target = '_blank';
  open.rel = 'noopener';
  open.onclick = () => { luisterTerug = { p, tijd: Date.now() }; };
  const resultaten = maak('div');
  const nietOp = maak('button', 'knop', 'Staat niet op Spotify');
  nietOp.onclick = async () => {
    p.spotify = { album: null, elders: p.spotify?.elders ?? [], gekeken: Date.now(), zelf: true };
    $('#bewerkDialoog').close();
    geluid.klik();
    await bewaarPlaten([p]);
  };
  const onder = maak('div', 'diensten');
  onder.append(open, nietOp);
  inhoud.append(plak, onder, resultaten);
  toonBlad('Album op Spotify', inhoud);

  const sp = spotify();
  if (!sp?.gekoppeld) return;
  resultaten.append(maak('p', 'leeg bezig', '…'));
  let albums;
  try {
    albums = await sp.zoekAlbums(artiest, titel);
  } catch (e) {
    resultaten.replaceChildren(maak('p', 'leeg klein', e.message ?? 'Spotify niet bereikbaar'));
    return;
  }
  if (albums.length < 3) {
    try {
      const meer = await sp.zoekAlbums('', `${artiest} ${titel}`);
      albums = [...albums, ...meer.filter((x) => !albums.some((y) => y.id === x.id))];
    } catch {
      // Ruimer zoeken mislukt: dan alleen de eerste resultaten.
    }
  }
  const grid = maak('div', 'kandidaten');
  for (const al of albums.slice(0, 12)) {
    const b = maak('button', 'kandidaat');
    if (al.id === p.spotify?.album) b.classList.add('huidig');
    const img = maak('img');
    img.alt = '';
    img.loading = 'lazy';
    const plaatje = al.images?.at(-2) ?? al.images?.[0];
    if (plaatje) img.src = plaatje.url;
    b.append(img, maak('span', null, `${(al.artists ?? []).map((x) => x.name).join(', ')} – ${al.name}${al.release_date ? ` (${al.release_date.slice(0, 4)})` : ''}`));
    b.onclick = () => zetSpotifyAlbum(p, al.id);
    grid.append(b);
  }
  resultaten.replaceChildren(albums.length ? grid : maak('p', 'leeg klein', 'Niets gevonden'));
}

// Een afspeelknop bij elk nummer dat ook op Spotify staat. Zonder tracklist van
// Discogs de nummers van Spotify zelf.
async function vulNummersSpotify(doos, p) {
  if (!spotifyGekoppeld()) return;
  const s = await vindLuister(p);
  if (!s?.album || !doos.isConnected) return;
  let nummers;
  try {
    nummers = await haalInfo(`s${s.album}`, () => spotify().nummers(s.album));
  } catch {
    return;
  }
  let lijst = $('ol.nummers', doos);
  if (!lijst) {
    lijst = maak('ol', 'nummers');
    for (const [n, t] of nummers.entries()) {
      const li = maak('li');
      li.dataset.titel = t.naam;
      const sec = Math.round(t.ms / 1000);
      li.append(maak('span', 'pos', String(n + 1)), maak('span', 'tit', t.naam), maak('span', 'duur', `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`));
      lijst.append(li);
    }
    const kop = maak('h4', null, 'Nummers');
    const feiten = $('dl.feiten', doos);
    if (feiten) feiten.after(kop, lijst);
    else doos.prepend(kop, lijst);
  }
  const items = [...lijst.children];
  const koppeling = koppelNummers(items.map((li) => li.dataset.titel ?? ''), nummers.map((t) => t.naam));
  items.forEach((li, n) => {
    const t = nummers[koppeling[n]];
    if (!t || $('.speelnummer', li)) return;
    const a = maak('a', 'speelnummer');
    a.innerHTML = icoon('luister');
    a.href = nummerLink(t.id);
    a.target = '_blank';
    a.rel = 'noopener';
    a.setAttribute('aria-label', `${t.naam} afspelen`);
    a.onclick = () => telDigitaal(p);
    li.append(a);
  });
}

function vraagTerugzetten(p) {
  const lijst = maak('div', 'bewerklijst');
  if (p.status === 'herkend') lijst.append(markeerRij(p));
  lijst.append(
    keuzeKnop('terug', 'Op zijn plek', `${vakNaam(p.vakId)}`, async () => {
      terugOpPlek(p);
      geluid.goed();
      await bewaarPlaten([p]);
    }),
    keuzeKnop('verplaats', 'Ergens anders', 'Kies het vak en de plek', () => kiesNieuwePlek(p)),
  );
  toonBlad('Terugzetten', lijst);
}

// Eerst het vak kiezen, dan in dat vak bladeren naar de plek.
function kiesNieuwePlek(p) {
  kiesVak('Naar welk vak?', p.vakId, (vak) => startPlaatsen(p, vak));
}

function startPlaatsen(p, vak) {
  staat.plaatsen = p.id;
  const balk = $('#plaatsBalk');
  const hoesje = $('.hoesje', balk);
  hoesje.style.backgroundImage = p.hoes ? `url("${p.hoes}")` : '';
  hoesje.style.backgroundColor = kaftKleur(p.artiest || p.rugTekst || p.id);
  $('.wat b', balk).textContent = p.titel || p.gelezen?.titel || 'Onbekende plaat';
  openVak(vak, buurNa(platenInVak(staat.platen, vak), p.id)?.id ?? null);
}

async function plaatsHier(kant) {
  const p = staat.perId.get(staat.plaatsen);
  if (!p) return stopPlaatsen();
  const doel = staat.lijst?.length ? staat.huidig : null;
  const veranderd = plaatsIn(staat.platen, p, staat.vak, doel, kant);
  staat.plaatsen = null;
  staat.huidig = p.id;
  staat.bakSleutel = null;
  geluid.goed();
  await bewaarPlaten(veranderd);
}

function stopPlaatsen() {
  staat.plaatsen = null;
  staat.bakSleutel = null;
  if (actief('vak')) renderVak();
  verversPlaatsBalk();
}

function verversPlaatsBalk() {
  const aan = !!staat.plaatsen && actief('vak');
  $('#plaatsBalk').hidden = !aan;
  document.body.classList.toggle('plaatst', aan);
  if (!aan) return;
  const leeg = !staat.lijst?.length;
  $('#plaatsVoor').hidden = leeg;
  $('#plaatsNa').textContent = leeg ? 'Hier' : 'Erna';
}

async function samenvoegen(a, b) {
  const { blijft, weg } = plakPlaten(a, b);
  staat.huidig = blijft.id;
  geluid.goed();
  await verwijderPlaten([weg]);
  await bewaarPlaten([blijft]);
}

// Verwijderen en daarna op dezelfde plek blijven staan.
async function verwijderMetBuur(p) {
  if (!(await bevestig('Plaat verwijderen?'))) return;
  if (staat.vak === p.vakId) staat.huidig = buurNa(staat.lijst?.length ? staat.lijst : platenInVak(staat.platen, p.vakId), p.id)?.id ?? null;
  await verwijderPlaten([p]);
}

function naarPlaatInVak(id) {
  const p = staat.perId.get(id);
  if (!p) return;
  if (staat.alleenOpen && p.status !== 'twijfel' && p.status !== 'onbekend') staat.alleenOpen = false;
  staat.huidig = id;
  renderVak();
}

// ---------- Plaat-blad ----------
function vakPlattegrond(vak) {
  const grid = maak('div', 'minikast');
  for (const id of vakIds()) {
    const i = maak('i');
    if (id === vak) i.className = 'hier';
    grid.append(i);
  }
  return grid;
}

// De foto van het vak, over de hele hoogte van de platen, met deze rug omlijnd.
// Breder dan het scherm: schuif ernaartoe, de rug staat al in het midden.
async function vulVakFoto(doos, plaat) {
  if (!plaat.fotoId || !plaat.rugBox) return;
  const m = await fotoMeta(plaat.fotoId);
  if (!m) return;
  const bereik = m.bereik ?? { boven: 0, onder: m.hoogte, midden: m.hoogte / 2 };
  const hoog = Math.max(1, bereik.onder - bereik.boven);
  // Minstens de breedte van het blad; dan wordt de strook hoger, nooit afgesneden.
  doos.hidden = false;
  const schaal = Math.max(150 / hoog, doos.clientWidth / m.breedte);
  doos.style.height = `${(hoog * schaal).toFixed(0)}px`;
  const b = plaat.rugBox;
  const hl = b.helling_links ?? 0;
  const hr = b.helling_rechts ?? 0;
  const punten = [bereik.boven, bereik.onder].flatMap((y) => [[xOpHoogte({ x: b.x_links, helling: hl }, y, bereik.midden), y]]);
  const rechts = [bereik.onder, bereik.boven].map((y) => [xOpHoogte({ x: b.x_rechts, helling: hr }, y, bereik.midden), y]);
  const rand = [...punten, ...rechts].map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const binnen = maak('div', 'binnen');
  binnen.style.width = `${m.breedte * schaal}px`;
  binnen.style.height = `${hoog * schaal}px`;
  const img = maak('img');
  img.alt = '';
  img.src = m.url;
  img.style.cssText = `width:${m.breedte * schaal}px;height:${m.hoogte * schaal}px;top:${-bereik.boven * schaal}px`;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 ${bereik.boven} ${m.breedte} ${hoog}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  const vlak = document.createElementNS(ns, 'path');
  vlak.setAttribute('d', `M0,${bereik.boven}H${m.breedte}V${bereik.onder}H0Z M${rand.split(' ').join(' L')}Z`);
  vlak.setAttribute('fill-rule', 'evenodd');
  vlak.setAttribute('class', 'donker');
  const lijn = document.createElementNS(ns, 'polygon');
  lijn.setAttribute('points', rand);
  lijn.setAttribute('class', 'rand');
  svg.append(vlak, lijn);
  binnen.append(img, svg);
  doos.append(binnen);
  const midden = ((b.x_links + b.x_rechts) / 2) * schaal;
  doos.scrollLeft = Math.max(0, midden - doos.clientWidth / 2);
}

// Sterren, favoriet en weg, en een korte opmerking.
function beoordelingBlok(plaat) {
  const blok = maak('div', 'beoordeling');
  const rij = markeerRij(plaat);
  const notitie = maak('textarea', 'notitie');
  notitie.rows = 1;
  notitie.maxLength = 500;
  notitie.placeholder = 'Opmerking';
  notitie.value = plaat.notitie ?? '';
  const groei = () => {
    notitie.style.height = 'auto';
    notitie.style.height = `${notitie.scrollHeight}px`;
  };
  notitie.oninput = groei;
  requestAnimationFrame(groei);
  notitie.onchange = () => {
    const tekst = notitie.value.trim();
    if (tekst !== (plaat.notitie ?? '')) wijzigBeoordeling(plaat, { notitie: tekst });
  };
  blok.append(rij, notitie);
  return blok;
}

// Meer over de plaat en de artiest, uit Discogs (alleen in het geheugen bewaard).
const infoCache = new Map();
function haalInfo(sleutel, ophalen) {
  if (!infoCache.has(sleutel)) infoCache.set(sleutel, ophalen().catch((e) => { infoCache.delete(sleutel); throw e; }));
  return infoCache.get(sleutel);
}

async function vulInfo(doos, plaat) {
  const d = discogs();
  if (!d || !plaat.discogsId || (plaat.status !== 'herkend' && plaat.status !== 'twijfel')) return;
  let r;
  try {
    r = await haalInfo(`r${plaat.discogsId}`, () => d.release(plaat.discogsId));
  } catch {
    return;
  }
  const regels = maak('dl', 'feiten');
  const feit = (naam, waarde) => {
    if (!waarde) return;
    regels.append(maak('dt', null, naam), maak('dd', null, String(waarde)));
  };
  feit('Uitgebracht', r.released_formatted || r.released || r.year);
  feit('Land', r.country);
  feit('Label', (r.labels ?? []).map((l) => [l.name.replace(/ \(\d+\)$/, ''), l.catno].filter(Boolean).join(' – ')).join(', '));
  feit('Formaat', (r.formats ?? []).map((f) => [f.qty > 1 ? `${f.qty}×` : '', f.name, ...(f.descriptions ?? [])].filter(Boolean).join(' ')).join(', '));
  feit('Stijl', [...(r.genres ?? []), ...(r.styles ?? [])].join(', '));
  const gem = r.community?.rating;
  if (gem?.count) feit('Op Discogs', `★ ${gem.average.toFixed(1)} (${gem.count}) · ${r.community.have ?? 0} hebben hem`);
  if (regels.children.length) doos.append(regels);

  const nummers = (r.tracklist ?? []).filter((t) => (t.type_ ?? 'track') === 'track');
  if (nummers.length) {
    doos.append(maak('h4', null, 'Nummers'));
    const lijst = maak('ol', 'nummers');
    for (const t of nummers) {
      const li = maak('li');
      li.dataset.titel = t.title || '';
      li.append(maak('span', 'pos', t.position || ''), maak('span', 'tit', t.title || ''), maak('span', 'duur', t.duration || ''));
      lijst.append(li);
    }
    doos.append(lijst);
  }

  const artiest = (r.artists ?? []).find((a) => a.id && !/^various$/i.test(a.name));
  if (artiest) vulArtiest(doos, d, artiest);
}

async function vulArtiest(doos, d, artiest) {
  let a;
  try {
    a = await haalInfo(`a${artiest.id}`, () => d.artiest(artiest.id));
  } catch {
    return;
  }
  const profiel = gewoneTekst(a.profile);
  if (!profiel) return;
  doos.append(maak('h4', null, String(a.name ?? artiest.name).replace(/ \(\d+\)$/, '')));
  const p = maak('p', 'profiel kort', profiel);
  p.onclick = () => p.classList.toggle('kort');
  doos.append(p);
}

// ---------- Artwork ----------
// Je eigen hoesfoto en alles wat Discogs van de release heeft; zonder Discogs de hoes.
async function artworkLijst(plaat) {
  const lijst = [];
  if (plaat.hoesFotoId) {
    const u = await fotoUrl(plaat.hoesFotoId).catch(() => null);
    if (u) lijst.push({ groot: u });
  }
  let vanDiscogs = [];
  const d = discogs();
  if (d && plaat.discogsId && (plaat.status === 'herkend' || plaat.status === 'twijfel')) {
    try {
      vanDiscogs = artworkVan(await haalInfo(`r${plaat.discogsId}`, () => d.release(plaat.discogsId)));
    } catch {
      vanDiscogs = [];
    }
  }
  if (vanDiscogs.length) lijst.push(...vanDiscogs);
  else if (plaat.hoes) lijst.push({ groot: plaat.hoes });
  return lijst;
}

// Inzoomen op één afbeelding: knijpen, dubbeltikken, en slepen als je bent
// ingezoomd. Niet ingezoomd veeg je gewoon naar de volgende afbeelding.
// Op een computer: dubbelklikken, knijpen op het trackpad of ctrl + scrollen.
function maakZoombaar(fig, img, bijZoom) {
  let z = { ...GEEN_ZOOM };
  let gebaar = null;
  let vorigeTik = null;
  let laatsteAanraking = 0;
  const maat = () => ({ breed: img.offsetWidth, hoog: img.offsetHeight });
  // Linkerbovenhoek van de niet-gezoomde afbeelding op het scherm.
  const hoek = () => {
    const r = img.getBoundingClientRect();
    return [r.left - z.x, r.top - z.y];
  };
  const punt = (x, y, h = hoek()) => [x - h[0], y - h[1]];
  const midden = (a, b) => [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2];
  const afstand = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
  const toon = (zacht = false) => {
    img.style.transition = zacht ? 'transform .22s ease-out' : 'none';
    img.style.transform = z.s > 1 ? `translate(${z.x}px, ${z.y}px) scale(${z.s})` : '';
    fig.classList.toggle('ingezoomd', z.s > 1);
    bijZoom(z.s > 1);
  };
  const zet = (nieuw, zacht) => {
    z = nieuw;
    toon(zacht);
  };

  fig.addEventListener('touchstart', (e) => {
    laatsteAanraking = Date.now();
    if (e.touches.length >= 2) {
      e.preventDefault();
      const [a, b] = e.touches;
      const h = hoek();
      gebaar = { soort: 'knijp', h, begin: { ...z }, van: punt(...midden(a, b), h), afstand: afstand(a, b) };
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      gebaar = { soort: z.s > 1 ? 'sleep' : 'tik', x: t.clientX, y: t.clientY, begin: { ...z }, tijd: Date.now(), bewogen: false };
    }
  }, { passive: false });
  fig.addEventListener('touchmove', (e) => {
    if (!gebaar) return;
    if (gebaar.soort === 'knijp' && e.touches.length >= 2) {
      e.preventDefault();
      const [a, b] = e.touches;
      zet(knijp(gebaar.begin, gebaar.van, punt(...midden(a, b), gebaar.h), afstand(a, b) / gebaar.afstand, maat()));
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      const dx = t.clientX - gebaar.x;
      const dy = t.clientY - gebaar.y;
      if (Math.hypot(dx, dy) > 8) gebaar.bewogen = true;
      if (gebaar.soort === 'sleep') {
        e.preventDefault();
        zet(schuif(gebaar.begin, dx, dy, maat()));
      }
    }
  }, { passive: false });
  fig.addEventListener('touchend', (e) => {
    laatsteAanraking = Date.now();
    if (!gebaar) return;
    if (gebaar.soort === 'knijp') {
      // Eén vinger blijft liggen: verder met slepen.
      if (e.touches.length === 1 && z.s > 1) {
        const t = e.touches[0];
        gebaar = { soort: 'sleep', x: t.clientX, y: t.clientY, begin: { ...z }, tijd: Date.now(), bewogen: true };
      } else gebaar = null;
      return;
    }
    if (!gebaar.bewogen && Date.now() - gebaar.tijd < 300) {
      const nu = { x: gebaar.x, y: gebaar.y, tijd: Date.now() };
      if (vorigeTik && nu.tijd - vorigeTik.tijd < 320 && Math.hypot(nu.x - vorigeTik.x, nu.y - vorigeTik.y) < 30) {
        e.preventDefault();
        zet(dubbeltik(z, punt(nu.x, nu.y), maat()), true);
        vorigeTik = null;
      } else vorigeTik = nu;
    }
    gebaar = null;
  }, { passive: false });
  fig.addEventListener('touchcancel', () => { gebaar = null; });
  // Safari: zelf knijpen, niet de hele pagina laten zoomen.
  fig.addEventListener('gesturestart', (e) => e.preventDefault());

  fig.addEventListener('dblclick', (e) => {
    if (Date.now() - laatsteAanraking < 800) return;
    zet(dubbeltik(z, punt(e.clientX, e.clientY), maat()), true);
  });
  fig.addEventListener('wheel', (e) => {
    // Knijpen op een trackpad komt binnen als ctrl + scrollen.
    if (!e.ctrlKey && z.s <= 1) return;
    e.preventDefault();
    if (e.ctrlKey) zet(zoomOm(z, Math.exp(-e.deltaY * 0.01), punt(e.clientX, e.clientY), maat()));
    else zet(schuif(z, -e.deltaX, -e.deltaY, maat()));
  }, { passive: false });
  fig.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || z.s <= 1) return;
    e.preventDefault();
    const begin = { ...z };
    const [x0, y0] = [e.clientX, e.clientY];
    const beweeg = (m) => zet(schuif(begin, m.clientX - x0, m.clientY - y0, maat()));
    const los = () => {
      removeEventListener('pointermove', beweeg);
      removeEventListener('pointerup', los);
    };
    addEventListener('pointermove', beweeg);
    addEventListener('pointerup', los);
  });
  return { terug: () => { if (z.s > 1) zet({ ...GEEN_ZOOM }, true); } };
}

// Schermvullend door de afbeeldingen bladeren. Onderaan: een andere versie kiezen.
function toonArtwork(beelden, { andereVersie = null } = {}) {
  const dlg = $('#artworkDialoog');
  const rij = maak('div', 'artrij');
  // Ingezoomd: niet naar de volgende afbeelding vegen.
  const bijZoom = (aan) => rij.classList.toggle('zoomt', aan);
  const zooms = [];
  for (const [i, b] of beelden.entries()) {
    const fig = maak('figure');
    const img = maak('img');
    img.alt = '';
    img.draggable = false;
    img.decoding = 'async';
    img.loading = i < 2 ? 'eager' : 'lazy';
    img.onerror = () => fig.classList.add('kapot');
    img.src = b.groot;
    fig.append(img);
    rij.append(fig);
    zooms.push(maakZoombaar(fig, img, bijZoom));
  }
  const teller = maak('span', 'artteller');
  const stippen = maak('div', 'kratvoortgang');
  beelden.forEach(() => stippen.append(maak('span')));
  const nu = () => Math.max(0, Math.min(beelden.length - 1, Math.round(rij.scrollLeft / (rij.clientWidth || 1))));
  const zet = () => {
    const i = nu();
    teller.textContent = beelden.length > 1 ? `${i + 1} / ${beelden.length}` : '';
    [...stippen.children].forEach((st, n) => (st.className = n === i ? 'nu' : ''));
  };
  const ga = (stap) => {
    zooms[nu()]?.terug();
    rij.scrollTo({ left: (nu() + stap) * rij.clientWidth, behavior: 'smooth' });
  };
  rij.onscroll = zet;
  const sluit = maak('button', 'sluiten');
  sluit.innerHTML = icoon('sluit');
  sluit.setAttribute('aria-label', 'Sluiten');
  sluit.onclick = () => dlg.close();
  const kop = maak('div', 'artkop');
  kop.append(teller, sluit);
  const pijlen = [[-1, 'links', 'Vorige'], [1, 'rechts', 'Volgende']].map(([stap, naam, label]) => {
    const b = maak('button', `rond artpijl ${naam}`);
    b.innerHTML = icoon(naam);
    b.setAttribute('aria-label', label);
    b.onclick = () => ga(stap);
    return b;
  });
  const midden = maak('div', 'artmidden');
  midden.append(rij, ...(beelden.length > 1 ? pijlen : []));
  const onder = maak('div', 'artonder');
  if (beelden.length > 1) onder.append(stippen);
  if (andereVersie) {
    const versie = maak('button', 'knop');
    versie.innerHTML = `${icoon('opnieuw')}Andere versie`;
    versie.onclick = () => {
      dlg.close();
      andereVersie();
    };
    onder.append(versie);
  }
  dlg.onkeydown = (e) => {
    if (e.key === 'ArrowLeft') ga(-1);
    if (e.key === 'ArrowRight') ga(1);
  };
  dlg.replaceChildren(kop, midden, onder);
  dlg.showModal();
  if (document.activeElement === sluit) sluit.blur();
  zet();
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
  // Een tik op de hoes: alle artwork (voor, achter, binnenhoes); daar ook een andere versie kiezen.
  const hoesKnopKop = maak('button', 'hoesknop');
  hoesKnopKop.setAttribute('aria-label', 'Artwork bekijken');
  hoesKnopKop.append(hoes);
  const beelden = plaat.status === 'bezig' ? Promise.resolve([]) : artworkLijst(plaat);
  if (plaat.status !== 'bezig') {
    const label = maak('span', 'versielabel');
    label.innerHTML = icoon('fotos');
    hoesKnopKop.append(label);
    beelden.then((lijst) => {
      if (lijst.length > 1) label.append(maak('b', null, String(lijst.length)));
    });
  }
  if (plaat.hoes) hoes.src = plaat.hoes;
  else if (plaat.hoesFotoId) fotoUrl(plaat.hoesFotoId).then((u) => { if (u) hoes.src = u; });
  const tekst = maak('div');
  tekst.append(maak('h3', null, plaat.titel || plaat.gelezen?.titel || (plaat.status === 'bezig' ? '…' : '?')));
  tekst.append(maak('div', null, plaat.artiest || plaat.gelezen?.artiest || ''));
  const formaat = gemengd(staat.platen, staat.kast) ? (formaatVan(plaat, staat.kast) === 'cd' ? 'CD' : 'LP') : null;
  tekst.append(maak('div', 'sub', [formaat, plaat.jaar, plaat.label, plaat.catno].filter(Boolean).join(' · ')));
  if (plaat.genres?.length) tekst.append(maak('div', 'sub', [...plaat.genres, ...(plaat.stijlen ?? [])].join(', ')));
  const { index, totaal } = plekInVak(plaat, staat.platen);
  const waar = maak('div', 'waar');
  waar.append(vakPlattegrond(plaat.vakId));
  const info = maak('div', 'plekinfo');
  info.append(maak('b', null, vakNaam(plaat.vakId)), `${plaat.nietGezien ? 'niet gezien bij de laatste scan' : plaat.eruit ? 'uit de kast' : `${index + 1} / ${totaal}`}${plaat.gedraaid ? ` · ${plaat.gedraaid}× gedraaid${plaat.gedraaidDigitaal ? `, ${plaat.gedraaidDigitaal} digitaal` : ''}` : ''}`);
  waar.append(info);
  tekst.append(waar);
  kop.append(hoesKnopKop, tekst);
  el.append(kop);
  if (plaat.status !== 'bezig') {
    const acties = maak('div', 'bladacties');
    acties.append(hoofdKnop(plaat, () => dlg.close()));
    if (kanLuisteren(plaat) && (plaat.status === 'herkend' || plaat.status === 'twijfel')) {
      acties.append(luisterKnop(plaat));
      const ander = maak('button', 'rond');
      ander.innerHTML = icoon('zoek');
      ander.setAttribute('aria-label', 'Ander album op Spotify');
      ander.onclick = () => kiesSpotifyAlbum(plaat);
      acties.append(ander);
    }
    const meerKnop = maak('button', 'rond meer');
    meerKnop.innerHTML = icoon('meer');
    meerKnop.setAttribute('aria-label', 'Meer');
    meerKnop.onclick = () => { dlg.close(); openBewerk(plaat); };
    acties.append(meerKnop);
    el.append(acties);
    if (plaat.status !== 'onbekend') el.append(beoordelingBlok(plaat));
  }
  el.append(maak('div', `status-band ${plaat.status}`));
  // Versies: meteen open bij twijfel of onbekend, anders achter de hoes.
  const versies = maak('div', 'versies');
  versies.hidden = plaat.status === 'herkend' || plaat.status === 'bezig';
  const toonVersies = () => {
    versies.hidden = false;
    requestAnimationFrame(() => versies.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  };
  hoesKnopKop.onclick = async () => {
    if (plaat.status === 'bezig') return;
    const lijst = await beelden;
    if (!lijst.length) toonVersies();
    else toonArtwork(lijst, { andereVersie: toonVersies });
  };
  el.append(versies);
  const vakFoto = maak('div', 'vakfoto');
  vakFoto.hidden = true;
  el.append(vakFoto);
  vulVakFoto(vakFoto, plaat);
  const meer = maak('div', 'plaatinfo');
  el.append(meer);
  vulInfo(meer, plaat).finally(() => vulNummersSpotify(meer, plaat));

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
        const vorigeMap = plaat.discogsMapId;
        kies(plaat, k);
        if (vorigeId && vorigeId !== k.discogsId) {
          ruimOudOp(plaat, vorigeId, vorigeInstance);
          if (plaat.rating || plaat.notitie) plaat.discogsTeSturen = { rating: !!plaat.rating, notitie: !!plaat.notitie };
        } else if (vorigeId === k.discogsId) {
          plaat.discogsInstanceId = vorigeInstance;
          plaat.discogsMapId = vorigeMap;
        }
        geluid.goed();
        dlg.close();
        await bewaarPlaten([plaat]);
        synchroniseer();
      };
      grid.append(b);
    }
    versies.append(grid);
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
    versies.append(vorm);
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
        const res = await discogs().zoek({ tekst: veld.value, formaat: formaatVan(plaat, staat.kast) });
        plaat.kandidaten = rangschik(gelezen, res).slice(0, 9).map(({ kandidaat }) => naarPlaat(kandidaat));
        openPlaat(plaat);
      } catch (fout) {
        meld(fout.message);
      }
    };
    versies.append(vorm);
  }

  const knoppen = maak('div', 'knoppen');
  if (plaat.discogsUrl) {
    const a = maak('a', 'knop');
    a.href = plaat.discogsUrl;
    a.target = '_blank';
    a.rel = 'noopener';
    a.innerHTML = `${icoon('uit')}Discogs`;
    knoppen.append(a);
    el.append(knoppen);
  }
  if (!dlg.open) dlg.showModal();
}

// ---------- Collectie ----------
function hoesKaart(p) {
  const kaart = maak('article', `hoeskaart${p.weg ? ' isweg' : ''}`);
  kaart.tabIndex = 0;
  kaart.setAttribute('role', 'button');
  const hoes = hoesVan(p);
  if (p.favoriet) {
    const hart = maak('span', 'favbadge');
    hart.innerHTML = icoon('hartvol');
    hoes.append(hart);
  }
  if (p.weg) hoes.append(maak('span', 'wegband', 'Weg'));
  if (gemengd(staat.platen, staat.kast)) hoes.append(maak('span', 'formaat', formaatVan(p, staat.kast) === 'cd' ? 'CD' : 'LP'));
  kaart.append(hoes);
  kaart.append(maak('b', null, p.titel || p.gelezen?.titel || (p.status === 'bezig' ? '…' : 'Onbekende plaat')));
  const wie = maak('span', 'wie', [p.artiest || p.gelezen?.artiest, p.jaar].filter(Boolean).join(' · ') || ' ');
  if (p.rating) wie.prepend(maak('span', 'sterklein', `${'★'.repeat(p.rating)} `));
  kaart.append(wie);
  kaart.onclick = () => gaNaarPlaat(p);
  kaart.onkeydown = (e) => { if (e.key === 'Enter') gaNaarPlaat(p); };
  return kaart;
}

function lijstVan(platen, { rechts = (p) => vakNaam(p.vakId), rang = false, knop = null } = {}) {
  const ul = maak('ul', `lijst${rang ? ' rang' : ''}`);
  for (const [n, p] of platen.entries()) {
    const li = maak('li');
    const img = maak('div', 'hoesje');
    if (p.hoes) img.style.backgroundImage = `url("${p.hoes}")`;
    else img.style.backgroundColor = kaftKleur(p.artiest || p.rugTekst || p.id);
    const tekst = maak('div', 'tekst');
    tekst.append(maak('b', null, p.titel || p.gelezen?.titel || p.rugTekst || '?'));
    tekst.append(maak('span', null, [p.artiest || p.gelezen?.artiest, p.jaar].filter(Boolean).join(' · ')));
    li.append(rang ? maak('span', 'nr', String(n + 1)) : maak('span', `stip ${p.status}`), img, tekst, maak('span', 'vaklabel', rechts(p)));
    if (knop) li.append(knop(p));
    li.onclick = () => gaNaarPlaat(p);
    ul.append(li);
  }
  return ul;
}

// Naar een plaat: in zijn vak, of het blad als hij daar niet (meer) staat.
function gaNaarPlaat(p) {
  if ($('#bewerkDialoog').open) $('#bewerkDialoog').close();
  if (p.nietGezien) openPlaat(p);
  else openVak(p.vakId, p.id);
}

const MAX_IN_RASTER = 400;

function renderCollectie() {
  // Zijn er geen LP's en cd's meer naast elkaar, dan valt dat filter weg.
  if (staat.zoek.formaat && !gemengd(staat.platen, staat.kast)) staat.zoek.formaat = '';
  const { tekst, genre, decennium, status, formaat } = staat.zoek;
  const zoektIets = !!(tekst.trim() || genre || decennium || status || formaat);
  let resultaat = tekst.trim() || genre || decennium ? zoek(staat.platen, staat.zoek) : [...staat.platen];
  if (status === 'herkend') resultaat = resultaat.filter((p) => p.status === 'herkend');
  if (status === 'open') resultaat = resultaat.filter((p) => p.status === 'twijfel' || p.status === 'onbekend');
  if (status === 'eruit') resultaat = resultaat.filter((p) => p.eruit);
  if (status === 'weg') resultaat = resultaat.filter((p) => p.nietGezien);
  if (formaat) resultaat = resultaat.filter((p) => formaatVan(p, staat.kast) === formaat);
  const t = telling(staat.platen);
  $('#collectieSub').textContent = t.totaal
    ? `${t.totaal} platen · ${t.herkend} herkend · ${t.twijfel + t.onbekend} niet herkend`
    : '';
  $('#collectieLeeg').hidden = staat.platen.length > 0;

  // Filters
  const chips = $('#facetten');
  chips.innerHTML = '';
  const chip = (label, aan, actie) => {
    const b = maak('button', aan ? 'aan' : '', label);
    b.onclick = () => { actie(); renderCollectie(); };
    chips.append(b);
  };
  // LP of CD, alleen als de collectie beide heeft.
  if (gemengd(staat.platen, staat.kast)) {
    chip('LP', formaat === 'lp', () => { staat.zoek.formaat = formaat === 'lp' ? '' : 'lp'; });
    chip('CD', formaat === 'cd', () => { staat.zoek.formaat = formaat === 'cd' ? '' : 'cd'; });
    chips.append(maak('span', 'scheiding'));
  }
  chip('Herkend', status === 'herkend', () => { staat.zoek.status = status === 'herkend' ? '' : 'herkend'; });
  chip('Niet herkend', status === 'open', () => { staat.zoek.status = status === 'open' ? '' : 'open'; });
  if (staat.platen.some((p) => p.eruit)) chip('Uit de kast', status === 'eruit', () => { staat.zoek.status = status === 'eruit' ? '' : 'eruit'; });
  if (staat.platen.some((p) => p.nietGezien)) chip('Niet gezien', status === 'weg', () => { staat.zoek.status = status === 'weg' ? '' : 'weg'; });
  const { genres, decennia } = facetten(staat.platen);
  if (decennia.length) chips.append(maak('span', 'scheiding'));
  for (const d of decennia) chip(`'${String(d).slice(2)}`, decennium === d, () => { staat.zoek.decennium = decennium === d ? null : d; });
  if (genres.length) chips.append(maak('span', 'scheiding'));
  for (const g of genres.slice(0, 14)) chip(g, genre === g, () => { staat.zoek.genre = genre === g ? '' : g; });
  const filtersAan = !!(genre || decennium || status || formaat);
  $('#filterKnop span').textContent = filtersAan ? 'Filters •' : 'Filters';

  // Waar de treffers staan: de kast met oplichtende ruggen.
  const doos = $('#zoekKast');
  doos.replaceChildren();
  if (zoektIets && resultaat.length) doos.append(renderKast({ treffers: new Set(resultaat.map((p) => p.id)) }));

  const gesorteerd = sorteer(resultaat, staat.sorteer).slice(0, MAX_IN_RASTER);
  const grid = $('#collectieGrid');
  if (staat.weergave === 'lijst') {
    grid.className = '';
    grid.replaceChildren(lijstVan(gesorteerd));
  } else {
    grid.className = 'raster';
    grid.replaceChildren(...gesorteerd.map((p) => hoesKaart(p)));
  }
  if (zoektIets && !resultaat.length) grid.replaceChildren(maak('p', 'leeg', 'Niets gevonden'));
}

// ---------- Favorieten ----------
// Vier lijsten: favoriet, de beste (4–5 sterren), meest gedraaid en weg.
const FAV_LIJSTEN = [
  ['favoriet', 'Favoriet'],
  ['beste', 'Beste'],
  ['gedraaid', 'Meest gedraaid'],
  ['weg', 'Weg'],
];
function renderFavorieten() {
  const favs = sorteer(staat.platen.filter((p) => p.favoriet), 'artiest');
  const beste = sorteer(staat.platen.filter((p) => p.rating >= 4), 'artiest').sort((a, b) => b.rating - a.rating);
  const top = meestGedraaid(staat.platen);
  const weg = staat.platen.filter((p) => p.weg).sort((a, b) => b.weg - a.weg);
  const aantal = { favoriet: favs.length, beste: beste.length, gedraaid: top.length, weg: weg.length };
  let lijst = staat.favLijst;
  if (!aantal[lijst]) lijst = FAV_LIJSTEN.map(([id]) => id).find((id) => aantal[id]) ?? 'favoriet';

  const keuze = $('#favLijsten');
  keuze.replaceChildren(...FAV_LIJSTEN.filter(([id]) => aantal[id] || id === 'favoriet').map(([id, naam]) => {
    const b = maak('button', null, naam);
    if (aantal[id] && id !== 'gedraaid') b.append(maak('small', null, String(aantal[id])));
    b.setAttribute('aria-pressed', String(id === lijst));
    b.onclick = () => {
      staat.favLijst = id;
      try { localStorage.setItem('lp.favlijst', id); } catch { /* alleen voor nu */ }
      geluid.tik?.();
      renderFavorieten();
    };
    return b;
  }));

  const heeftDigitaal = top.some((p) => p.gedraaidDigitaal);
  const soort = heeftDigitaal ? staat.topSoort : 'alles';
  $('#topSoort').hidden = lijst !== 'gedraaid' || !heeftDigitaal;
  for (const b of document.querySelectorAll('#topSoort button')) b.setAttribute('aria-pressed', String(b.dataset.soort === soort));

  const inhoud = $('#favInhoud');
  const raster = (platen) => {
    const r = maak('div', 'raster');
    r.append(...platen.map((p) => hoesKaart(p)));
    return r;
  };
  if (lijst === 'favoriet') inhoud.replaceChildren(raster(favs));
  else if (lijst === 'beste') inhoud.replaceChildren(raster(beste));
  else if (lijst === 'gedraaid') {
    const platen = heeftDigitaal ? meestGedraaid(staat.platen, 20, soort) : top;
    inhoud.replaceChildren(lijstVan(platen, { rang: true, rechts: (p) => `${aantalGedraaid(p, soort)}×` }));
  } else {
    // Weg: waar ze staan, en een knop om ze toch te houden.
    inhoud.replaceChildren(lijstVan(weg, {
      rechts: (p) => {
        const { index } = plekInVak(p, staat.platen);
        return index >= 0 ? `${vakNaam(p.vakId)} · ${index + 1}` : vakNaam(p.vakId);
      },
      knop: (p) => {
        const b = maak('button', 'rond terugknop');
        b.innerHTML = icoon('terug');
        b.setAttribute('aria-label', 'Toch houden');
        b.onclick = async (e) => {
          e.stopPropagation();
          zetWeg(p, false);
          geluid.klik();
          await bewaarPlaten([p]);
        };
        return b;
      },
    }));
  }
  $('#favorietenLeeg').hidden = aantal[lijst] > 0;
}

// ---------- Platenkast ----------
// De kast als raster, met per vak een streepje per plaat in de kleur van zijn status.
function renderKast({ treffers = null } = {}) {
  const grid = maak('div', 'kastgrid');
  if (treffers) grid.classList.add('zoekt');
  for (const id of vakIds()) {
    const vak = maak('button', 'vak');
    vak.dataset.vak = id;
    const inVak = platenInVak(staat.platen, id);
    vak.setAttribute('aria-label', `${vakNaam(id)}, ${inVak.length} platen`);
    vak.append(maak('span', 'naam', vakNaam(id)));
    if (!inVak.length) {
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
    // Bij zoeken: naar de eerste treffer in dit vak.
    vak.onclick = () => openVak(id, treffers ? inVak.find((p) => treffers.has(p.id))?.id ?? null : null);
    grid.append(vak);
  }
  return grid;
}

// De foto waar de meeste platen van een vak vandaan komen.
function hoofdFoto(inVak) {
  const tel = new Map();
  for (const p of inVak) if (p.fotoId && p.rugBox) tel.set(p.fotoId, (tel.get(p.fotoId) ?? 0) + 1);
  return [...tel.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function vakKaart(id) {
  const inVak = platenInVak(staat.platen, id);
  const t = telling(staat.platen, id);
  const kaart = maak('button', 'vakkaart');
  if (staat.bezig.has(id)) kaart.classList.add('bezig');
  const foto = maak('div', 'foto');
  const strook = maak('div', 'strook');
  const fotoId = hoofdFoto(inVak);
  if (fotoId) {
    const img = maak('img');
    img.alt = '';
    foto.append(img);
    fotoMeta(fotoId).then((m) => {
      if (!m) return;
      img.src = m.url;
      const midden = m.bereik?.midden ?? m.hoogte / 2;
      img.style.objectPosition = `50% ${((midden / m.hoogte) * 100).toFixed(1)}%`;
      strook.replaceChildren(...inVak.filter((p) => p.fotoId === fotoId).map((p) => {
        const i = maak('i', p.status);
        i.style.left = `${(p.rugBox.x_links / m.breedte) * 100}%`;
        i.style.width = `${((p.rugBox.x_rechts - p.rugBox.x_links) / m.breedte) * 100}%`;
        return i;
      }));
    });
  } else {
    strook.classList.add('gelijk');
    strook.append(...inVak.map((p) => maak('i', p.status)));
  }
  kaart.append(foto, strook);
  const onder = maak('div', 'onder');
  const tekst = maak('div');
  const kop = maak('h2', null, `${vakNaam(id)}`);
  const cd = soortVan(staat.kast, id) === 'cd';
  if (cd) kop.append(maak('span', 'formaat', 'CD'));
  tekst.append(kop);
  const tel = maak('div', 'tel');
  tel.append(maak('span', null, `${t.totaal} ${cd ? "cd's" : 'platen'}`));
  const goed = maak('span');
  goed.append(maak('span', 'stip herkend'), `${t.herkend}`);
  const open = maak('span');
  open.append(maak('span', 'stip onbekend'), `${t.twijfel + t.onbekend}`);
  tel.append(goed, open);
  tekst.append(tel);
  const pijl = maak('span', 'pijltje');
  pijl.innerHTML = icoon('rechts');
  onder.append(tekst, pijl);
  kaart.append(onder);
  kaart.onclick = () => openVak(id);
  return kaart;
}

function leegVakKaart(id) {
  const kaart = maak('button', 'vakkaart nieuw');
  const onder = maak('div', 'onder');
  const tekst = maak('div');
  const kop = maak('h2', null, vakNaam(id));
  if (soortVan(staat.kast, id) === 'cd') kop.append(maak('span', 'formaat', 'CD'));
  tekst.append(kop, maak('div', 'sub', staat.bezig.has(id) ? 'Bezig…' : 'Nog geen foto'));
  const cam = maak('span');
  cam.innerHTML = icoon('camera');
  onder.append(tekst, cam);
  kaart.append(onder);
  kaart.onclick = () => openVak(id);
  return kaart;
}

function renderKastScherm() {
  const vakken = vakIds();
  const t = telling(staat.platen);
  $('#kastSub').textContent = staat.geladen ? `${vakken.length} ${vakken.length === 1 ? 'vak' : 'vakken'} · ${t.totaal} platen` : '';
  $('#kastLeegKnop').hidden = !staat.geladen || vakken.length > 0;
  const kaarten = [];
  const leeg = [];
  for (const id of vakken) {
    if (platenInVak(staat.platen, id).length) kaarten.push(vakKaart(id));
    else leeg.push(leegVakKaart(id));
  }
  const rest = maak('div', 'leegvakken');
  rest.append(...leeg);
  $('#vakKaarten').replaceChildren(...kaarten, ...(leeg.length ? [rest] : []));
}

// ---------- Scannen: eerst het vak, dan de foto ----------
function kiesVak(titel, gemarkeerd, bijKeuze, uitleg = '', zonder = null) {
  $('#kiesTitel').textContent = titel;
  $('#kiesSub').textContent = uitleg;
  $('#kiesSub').hidden = !uitleg;
  const grid = $('#scanKast');
  const nieuw = maak('button', 'nieuw');
  nieuw.innerHTML = icoon('plus');
  nieuw.append(maak('span', null, 'Nieuw vak'));
  nieuw.onclick = async () => {
    $('#scanDialoog').close();
    const id = await maakVak();
    if (id) bijKeuze(id);
  };
  grid.replaceChildren(...vakIds().filter((id) => id !== zonder).map((id) => {
    const b = maak('button');
    if (id === gemarkeerd) b.classList.add('laatst');
    const n = platenInVak(staat.platen, id).length;
    b.append(vakNaam(id), maak('small', null, n ? `${n} platen` : 'leeg'));
    b.onclick = () => {
      $('#scanDialoog').close();
      bijKeuze(id);
    };
    return b;
  }), nieuw);
  $('#scanDialoog').showModal();
}

function openScan() {
  kiesVak('Welk vak scan je?', staat.vak, startScan, 'Kies het vak en dan een foto van de ruggen.');
}

// ---------- Vakken: toevoegen, hernoemen, verwijderen ----------
// Een naam vragen in een eigen venster (prompt() werkt niet in een artifact).
// soort ('lp' of 'cd'): ook laten kiezen tussen LP's en cd's; staat daarna in dlg.dataset.soort.
function vraagNaam(titel, standaard, soort = null) {
  const dlg = $('#naamDialoog');
  $('h2', dlg).textContent = titel;
  const keuze = $('.vaksoort', dlg);
  keuze.hidden = !soort;
  const kies = (s) => {
    dlg.dataset.soort = s;
    for (const b of keuze.children) b.setAttribute('aria-pressed', String(b.dataset.soort === s));
  };
  if (soort) kies(soort);
  for (const b of keuze.children) b.onclick = () => kies(b.dataset.soort);
  const veld = $('input', dlg);
  veld.value = standaard;
  dlg.returnValue = '';
  dlg.showModal();
  veld.select();
  return new Promise((ok) => {
    dlg.onclose = () => ok(dlg.returnValue === 'ja' ? veld.value.trim() : null);
  });
}

async function maakVak() {
  // Standaard de soort van het laatste vak: wie cd's toevoegt, doet dat vaak achter elkaar.
  const laatste = staat.kast.vakken.at(-1);
  const naam = await vraagNaam('Nieuw vak', voorstelNaam(staat.kast), laatste ? soortVan(staat.kast, laatste.id) : 'lp');
  if (naam == null) return null;
  const id = `v-${db.nieuwId()}`;
  return (await bewaarKast(nieuwVak(staat.kast, id, naam, $('#naamDialoog').dataset.soort))) ? id : null;
}

async function hernoemHuidigVak(id) {
  const naam = await vraagNaam('Vak hernoemen', vakNaam(id));
  if (!naam) return;
  await bewaarKast(hernoemVak(staat.kast, id, naam));
}

async function verwijderVak(id) {
  const alle = staat.platen.filter((p) => p.vakId === id);
  const weg = async () => {
    if (await bewaarKast(zonderVak(staat.kast, id))) {
      toonScherm('kast');
      meld(`${vakNaam(id)} verwijderd`, true);
    }
  };
  if (!alle.length) {
    if (await bevestig(`${vakNaam(id)} verwijderen?`)) await weg();
    return;
  }
  const lijst = maak('div', 'bewerklijst');
  lijst.append(
    keuzeKnop('verplaats', 'Platen naar een ander vak', `${alle.length} ${alle.length === 1 ? 'plaat' : 'platen'}`, () => {
      kiesVak('Naar welk vak?', null, async (doel) => {
        const naam = vakNaam(id);
        await bewaarPlaten(verhuisVak(staat.platen, id, doel));
        if (await bewaarKast(zonderVak(staat.kast, id))) {
          openVak(doel);
          meld(`${naam} verwijderd`, true);
        }
      }, '', id);
    }),
    keuzeKnop('weg', 'Met platen verwijderen', '', async () => {
      if (!(await bevestig(`${vakNaam(id)} en ${alle.length} ${alle.length === 1 ? 'plaat' : 'platen'} verwijderen?`))) return;
      await verwijderPlaten(alle);
      await weg();
    }, 'gevaar'),
  );
  toonBlad(`${vakNaam(id)} verwijderen`, lijst);
}

function openVakMenu(id) {
  const n = platenInVak(staat.platen, id).length;
  const lijst = maak('div', 'bewerklijst');
  lijst.append(keuzeKnop('pen', 'Hernoemen', '', () => hernoemHuidigVak(id)));
  const cd = soortVan(staat.kast, id) === 'cd';
  lijst.append(keuzeKnop('raster', cd ? "Dit zijn LP's" : "Dit zijn cd's", cd ? "Nu: cd's" : "Nu: LP's", async () => {
    await bewaarKast(zetSoort(staat.kast, id, cd ? 'lp' : 'cd'));
    verversOverzicht();
  }));
  if (n) {
    lijst.append(keuzeKnop('min', 'Leegmaken', `${n} ${n === 1 ? 'plaat' : 'platen'} verwijderen`, async () => {
      if (!(await bevestig(`${vakNaam(id)} leegmaken?`))) return;
      await verwijderPlaten(staat.platen.filter((p) => p.vakId === id));
    }));
  }
  lijst.append(keuzeKnop('weg', 'Vak verwijderen', '', () => verwijderVak(id), 'gevaar'));
  toonBlad(vakNaam(id), lijst);
}

// ---------- Instellingen ----------
function renderInstellingen() {
  $('#claudeSleutel').value = opslag.claude;
  $('#openaiSleutel').value = opslag.openai;
  $('#discogsToken').value = opslag.discogs;
  $('#autoDiscogs').checked = opslag.auto;
  for (const r of document.querySelectorAll('input[name="niveau"]')) r.checked = r.value === opslag.niveau;
  renderStatistiek();
  renderSmaakKaart();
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
  const data = { versie: 2, kast: staat.kast, platen: staat.platen };
  const a = maak('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = `groef-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

async function importeer(bestand) {
  const data = JSON.parse(await bestand.text());
  if (!Array.isArray(data.platen)) throw new Error('Geen geldig bestand');
  if (!(await bevestig(`${data.platen.length} platen importeren? Bestaande platen met hetzelfde id worden overschreven.`))) return;
  await bewaarPlaten(data.platen);
  // Vakken uit het bestand erbij; de namen uit het bestand gaan voor.
  const erbij = kastVan(data.kast);
  const namen = new Map(erbij.vakken.map((v) => [v.id, v.naam]));
  const cds = new Set(erbij.vakken.filter((v) => v.soort === 'cd').map((v) => v.id));
  const vakken = staat.kast.vakken.map((v) => ({ ...v, naam: namen.get(v.id) || v.naam, ...(cds.has(v.id) ? { soort: 'cd' } : {}) }));
  for (const v of erbij.vakken) if (!vakken.some((w) => w.id === v.id)) vakken.push(v);
  await bewaarKast(ruimOp({ vakken }, staat.platen));
  renderInstellingen();
}

// ---------- Start ----------
async function laadPlaten() {
  const bron = await opslagBron;
  try {
    const [opgeslagen, geladen] = await Promise.all([bron.haalKast(), bron.alle()]);
    for (const p of geladen) {
      // Een plaat die midden in het werk bleef hangen, krijgt een vraagteken.
      if (p.status === 'bezig') p.status = p.discogsId ? 'twijfel' : 'onbekend';
    }
    // Houden, twijfel en bewaren bestaan niet meer; weg wordt het label.
    const omgezet = geladen.filter(markeringenBijwerken);
    neemOp(geladen);
    if (omgezet.length) bewaarPlaten(omgezet);
    const kast = ruimOp(kastVan(opgeslagen), staat.platen);
    staat.geladen = true;
    staat.laadFout = false;
    if (JSON.stringify(kast) !== JSON.stringify(opgeslagen)) await bewaarKast(kast);
    else staat.kast = kast;
  } catch (e) {
    // Niet doen alsof de kast leeg is: opnieuw proberen, en tot dan niets aan de kast veranderen.
    staat.laadFout = true;
    meld(`Collectie niet geladen: ${e.message ?? 'onbekende fout'}`);
    clearTimeout(laadPlaten.timer);
    laadPlaten.timer = setTimeout(laadPlaten, 10000);
  }
  verversBewaard(bron);
  verversOverzicht();
  if (staat.geladen) synchroniseer();
}

// formaat ('lp' of 'cd'): een foto van ruggen. Liggen de ruggen, dan is de foto een
// kwartslag gedraaid (een telefoon die plat naar beneden wijst, gokt de stand vaak
// verkeerd): dan rechtzetten. Welke kant op vraagt de app aan het model; lukt dat
// niet, dan linksom, wat de gewone vergissing van de telefoon ongedaan maakt.
async function leesFotoBestand(bestand, formaat = null) {
  const bmp = await createImageBitmap(bestand);
  let bron = bmp;
  if (formaat && ligtGedraaid(bmp)) {
    let rechtsom = false;
    try {
      const klein = await naarJpeg(bmp, bmp.width, bmp.height, 0.8, 1024);
      rechtsom = (await leesDraai(sleutels(), klein, opslag.niveau, formaat)) === 'rechtsom';
    } catch {
      // Geen antwoord: dan de gewone richting.
    }
    bron = draaiKwart(bmp, rechtsom);
  }
  const jpeg = await naarJpeg(bron, bron.width, bron.height);
  bmp.close?.();
  return jpeg;
}

function start() {
  document.body.classList.toggle('artifact', alsArtifact());

  bak = new Bak($('#kaften'), {
    bijPositie,
    bijWissel,
    bijTik: (i) => { const p = staat.lijst?.[i]; if (p) openPlaat(p); },
  });
  const zetRichting = (r) => {
    bak.zetRichting(r);
    $('#richting').innerHTML = icoon(r === 'opzij' ? 'opzij' : 'omlaag');
    $('#richting').setAttribute('aria-label', r === 'opzij' ? 'Bladeren opzij' : 'Bladeren omlaag');
  };
  zetRichting(localStorage.getItem('lp.bladeren') === 'opzij' ? 'opzij' : 'omlaag');
  $('#richting').onclick = () => {
    const nieuw = bak.richting === 'opzij' ? 'omlaag' : 'opzij';
    localStorage.setItem('lp.bladeren', nieuw);
    zetRichting(nieuw);
  };
  panorama = new Panorama($('#panorama'), { bijSlepen: bijSlepenFoto, bijLos: bijLosFoto });

  // Navigatie
  $('#naarKast').onclick = () => toonScherm('kast');
  $('#naarInstellingen').onclick = () => toonScherm(actief('instellingen') ? 'kast' : 'instellingen');
  $('#discogsKnop').onclick = naarDiscogs;
  for (const t of document.querySelectorAll('.tabs [data-tab]')) {
    t.onclick = () => (t.dataset.tab === 'scannen' ? openScan() : toonScherm(t.dataset.tab));
  }

  // Collectie
  $('#zoekveld').oninput = (e) => { staat.zoek.tekst = e.target.value; renderCollectie(); };
  $('#filterKnop').onclick = () => {
    const open = $('#facetten').hidden;
    $('#facetten').hidden = !open;
    $('#filterKnop').setAttribute('aria-expanded', String(open));
  };
  const sorteerKeuze = $('#sorteer');
  for (const [waarde, label] of Object.entries(SORTERINGEN)) {
    const o = maak('option', null, label);
    o.value = waarde;
    sorteerKeuze.append(o);
  }
  sorteerKeuze.value = staat.sorteer;
  sorteerKeuze.onchange = () => { staat.sorteer = sorteerKeuze.value; localStorage.setItem('lp.sorteer', staat.sorteer); renderCollectie(); };
  const weergave = (w) => {
    staat.weergave = w;
    localStorage.setItem('lp.weergave', w);
    $('#alsRaster').setAttribute('aria-pressed', String(w === 'raster'));
    $('#alsLijst').setAttribute('aria-pressed', String(w === 'lijst'));
    renderCollectie();
  };
  $('#alsRaster').onclick = () => weergave('raster');
  $('#alsLijst').onclick = () => weergave('lijst');
  $('#alsRaster').setAttribute('aria-pressed', String(staat.weergave === 'raster'));
  $('#alsLijst').setAttribute('aria-pressed', String(staat.weergave === 'lijst'));

  // Platenkast
  $('#vakToevoegen').onclick = async () => {
    const id = await maakVak();
    if (id) openVak(id);
  };
  $('#kastLeegKnop').onclick = $('#vakToevoegen').onclick;

  // Scannen
  $('#scanInvoer').onchange = (e) => {
    const bestand = e.target.files[0];
    e.target.value = '';
    if (!bestand || !staat.scanVak) return;
    if (!actief('vak') || staat.vak !== staat.scanVak) openVak(staat.scanVak);
    fotoGekozen(bestand, staat.scanVak, staat.scanModus).catch((fout) => meld(fout.message ?? String(fout)));
  };

  // Vak
  $('#terug').onclick = () => toonScherm('kast');
  $('#nakijkKnop').onclick = () => kijkVakNa(staat.vak).catch((e) => meld(e.message ?? String(e)));
  const kiesFoto = (e) => {
    const bestand = e.target.files[0];
    e.target.value = '';
    fotoGekozen(bestand, staat.vak).catch((fout) => meld(fout.message ?? String(fout)));
  };
  $('#fotoKnop').onclick = () => startScan(staat.vak);
  $('#plaatsVoor').onclick = () => plaatsHier('voor');
  $('#plaatsNa').onclick = () => plaatsHier('na');
  $('#plaatsStop').onclick = stopPlaatsen;
  $('#fotoInvoerLeeg').onchange = kiesFoto;
  $('#hoesInvoer').onchange = async (e) => {
    const bestand = e.target.files[0];
    e.target.value = '';
    const doel = staat.hoesVoor;
    staat.hoesVoor = null;
    if (!bestand || !doel) return;
    geluid.klik();
    try {
      await verwerkHoes(await leesFotoBestand(bestand), doel);
    } catch (fout) {
      meld(fout.message ?? String(fout));
    }
  };
  $('#filterOpen').onclick = () => {
    staat.alleenOpen = !staat.alleenOpen;
    staat.behoud.clear();
    staat.bakSleutel = null;
    renderVak();
  };
  $('#vakMeer').onclick = () => openVakMenu(staat.vak);
  document.addEventListener('keydown', (e) => {
    if (!actief('vak') || document.querySelector('dialog[open]') || e.target.matches('input, textarea, select')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') bak.ga(bak.index - 1);
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') bak.ga(bak.index + 1);
  });
  addEventListener('resize', () => { if (actief('vak')) renderPanorama(); planBakAan(); });
  addEventListener('orientationchange', planBakAan);
  if (window.ResizeObserver) {
    const kijker = new ResizeObserver(planBakAan);
    for (const el of ['#plekKaart', '.vakkop', '#vakStand', '#panorama']) kijker.observe($(el));
  }

  // Instellingen
  $('#claudeSleutel').onchange = (e) => { opslag.claude = e.target.value; };
  $('#openaiSleutel').onchange = (e) => { opslag.openai = e.target.value; };
  $('#kostenWissen').onclick = () => {
    localStorage.removeItem('lp.kosten');
    verversKosten();
  };
  zetKostenTeller(telKosten);
  verversKosten();
  for (const r of document.querySelectorAll('input[name="niveau"]')) {
    r.onchange = () => { if (r.checked) opslag.niveau = r.value; };
  }
  $('#discogsToken').onchange = (e) => { opslag.discogs = e.target.value; $('#discogsWie').textContent = ''; verversSyncTeller(); verversDiscogsKnop(); };
  $('#autoDiscogs').onchange = (e) => { opslag.auto = e.target.checked; if (e.target.checked) synchroniseer(); };
  $('#discogsTest').onclick = async () => {
    opslag.discogs = $('#discogsToken').value;
    verversDiscogsKnop();
    try {
      const naam = await discogs().identiteit();
      $('#discogsWie').textContent = `✓ ${naam}`;
    } catch (e) {
      $('#discogsWie').textContent = '';
      meld(e.message ?? 'Geen verbinding met Discogs');
    }
  };
  $('#syncNu').onclick = () => synchroniseer(true);
  $('#spotifyKoppel').onclick = async () => {
    if (spotifyGekoppeld()) {
      spotifyOpslag.bewaar(null);
      verversSpotify();
      return;
    }
    location.href = await spotify().begin(redirectVoor(location));
  };
  for (const b of document.querySelectorAll('#topSoort button')) {
    b.onclick = () => {
      staat.topSoort = b.dataset.soort;
      localStorage.setItem('lp.topsoort', staat.topSoort);
      renderFavorieten();
    };
  }
  $('#exporteer').onclick = exporteer;
  $('#smaakInvoer').onchange = (e) => {
    const lijst = [...e.target.files];
    e.target.value = '';
    leesSpotifyData(lijst);
  };
  $('#smaakOpnieuw').onclick = () => bepaalSmaak();
  $('#importeer').onchange = (e) => importeer(e.target.files[0]).catch((fout) => meld(fout.message));

  for (const dlg of document.querySelectorAll('dialog')) {
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    for (const s of dlg.querySelectorAll('.sluiten')) s.addEventListener('click', () => dlg.close());
  }

  $('#nietBewaard').onclick = async () => {
    const bron = await opslagBron;
    if (bron.tijdelijk) meld('Niet ingelogd: platen worden niet bewaard. Exporteer ze via Instellingen.');
    else if (staat.laadFout) laadPlaten();
    else probeerBewaren();
  };
  // Waarschuwen bij weggaan of herladen terwijl er nog iets niet bewaard is.
  addEventListener('beforeunload', (e) => {
    if (staat.onbewaard.size) e.preventDefault();
  });

  verversSyncTeller();
  verversDiscogsKnop();
  verversSpotify();
  const begin = { sleutel: !!(opslag.claude || opslag.openai), artifact: alsArtifact() };
  toonScherm(startScherm(begin));
  spotifyTerug();
  laadPlaten().then(() => {
    if (!staat.geladen) return;
    const naar = naHetLaden({ ...begin, aantal: staat.platen.length, scherm: document.querySelector('.scherm.actief')?.id });
    if (naar) toonScherm(naar);
  });

  if (!alsArtifact() && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
  // Voor het herstel in index.html: de app is goed gestart.
  window.__lpGestart = true;
}

// Terug van het inloggen bij Spotify (?code=…&state=…).
async function spotifyTerug() {
  const params = new URLSearchParams(location.search);
  if (alsArtifact() || !params.has('state') || !(params.has('code') || params.has('error'))) return;
  history.replaceState(null, '', location.pathname + location.hash);
  let terug = null;
  try {
    terug = await spotify().rondAf(params);
    geluid.goed();
  } catch (e) {
    meld(e.message);
  }
  if (terug === 'playlist') {
    toonScherm('ontdek');
    maakWeekPlaylist().catch((e) => meld(e.message));
    return;
  }
  toonScherm('instellingen');
  verversSpotify();
}

async function verversSpotify() {
  const knop = $('#spotifyKoppel');
  if (!knop) return;
  const aan = spotifyGekoppeld();
  knop.textContent = aan ? 'Ontkoppelen' : 'Koppelen';
  $('#spotifyWie').textContent = '';
  if (!aan) return;
  try {
    $('#spotifyWie').textContent = `✓ ${await spotify().naam()}`;
  } catch {
    $('#spotifyWie').textContent = '✓';
  }
}


// ---------- Ontdekken ----------
// Per thema een stapel van de week. Bladeren mag gewoon; opzetten, luisteren en
// bewaren alleen als je wilt. Na het draaien: houden, twijfel of weg.
const DAG_MS = 24 * 3600 * 1000;
const ontdek = {
  thema: null,
  index: 0,
  haalStapels() { try { return JSON.parse(localStorage.getItem('lp.stapels')); } catch { return null; } },
  bewaarStapels(s) { try { localStorage.setItem('lp.stapels', JSON.stringify(s)); } catch { /* alleen voor nu */ } },
};
let stapelsGeheugen = null;
let smaakProfiel = null;
let smaakCache = null;
function profielNu() {
  if (smaakProfiel === null) {
    try { smaakProfiel = JSON.parse(localStorage.getItem('lp.smaak')) ?? false; } catch { smaakProfiel = false; }
  }
  return smaakProfiel || null;
}
function bewaarProfiel(p) {
  smaakProfiel = p;
  smaakCache = null;
  try { localStorage.setItem('lp.smaak', JSON.stringify(p)); } catch { /* te groot of geen opslag: alleen voor nu */ }
}
function smaakNu() {
  const p = profielNu();
  if (!p) return null;
  if (smaakCache?.profiel !== p) smaakCache = { profiel: p, smaak: smaakVan(p) };
  return smaakCache.smaak;
}
function vergeetStapels() {
  stapelsGeheugen = null;
  ontdek.bewaarStapels(null);
}

// De stapels van deze week; een nieuwe week (of een nieuwe smaak) geeft nieuwe.
function stapelsNu() {
  let s = stapelsGeheugen ?? ontdek.haalStapels();
  if (!s || s.week !== weekVan() || s.versie !== STAPEL_VERSIE) {
    s = stapelsVanDeWeek(staat.platen, smaakNu());
    ontdek.bewaarStapels(s);
  }
  stapelsGeheugen = s;
  return s;
}

// De platen van een stapel die er nog zijn. Wat deze week al gedraaid is, blijft liggen.
function stapelPlaten(id) {
  return (stapelsNu().themas[id] ?? []).map((k) => ({ p: staat.perId.get(k.id), k })).filter(({ p }) => p && !p.nietGezien);
}
const themaNaam = (id) => themaVan(id).naam;

// Ligt deze plaat in een stapel van deze week (of is hij Pa's plaat)?
function inStapels(id) {
  const s = stapelsNu();
  return s.pa?.id === id || Object.values(s.themas).some((lijst) => lijst.some((k) => k.id === id));
}

function renderOntdek() {
  const doos = $('#ontdekInhoud');
  if (ontdek.thema && stapelPlaten(ontdek.thema).length) {
    renderThema(doos);
    return;
  }
  ontdek.thema = null;
  const s = stapelsNu();
  const kop = maak('div', 'kopregel');
  const titel = maak('div');
  titel.append(maak('h1', null, 'Ontdek'), maak('p', 'sub', `Week ${Number(s.week.split('W')[1])}`));
  const pillen = maak('div', 'ontdekpillen');
  if (!profielNu()) {
    const b = maak('button', 'pil smaakpil');
    b.innerHTML = `${icoon('luister')}<span>Smaak</span>`;
    b.onclick = () => $('#smaakInvoer').click();
    pillen.append(b);
  }
  kop.append(titel, pillen);
  const raster = maak('div', 'stapels');
  const ids = THEMAS.map((t) => t.id).filter((id) => s.themas[id]);
  for (const id of ids) {
    const platen = stapelPlaten(id);
    if (!platen.length) continue;
    const b = maak('button', 'stapel');
    const fan = maak('div', 'fan');
    for (const { p } of platen.slice(0, 3).reverse()) fan.append(minihoes(p));
    const gedraaid = platen.filter(({ p }) => p.ontdekt && weekVan(p.ontdekt) === s.week).length;
    b.append(fan, maak('b', null, themaNaam(id)), maak('small', null, gedraaid ? `${gedraaid} van ${platen.length} gedraaid` : `${platen.length} platen`));
    b.onclick = () => {
      ontdek.thema = id;
      ontdek.index = 0;
      geluid.tik();
      renderOntdek();
      window.scrollTo(0, 0);
    };
    raster.append(b);
  }
  if (!raster.childElementCount) {
    const leeg = maak('div', 'leeg');
    leeg.innerHTML = icoon('plaat');
    raster.append(leeg);
  }
  const balk = playlistBalk();
  doos.replaceChildren(...[kop, balk, pasPlaat(s), raster].filter(Boolean));
}

// Pa's plaat: de ontdekking van de week, groot bovenaan.
function pasPlaat(s) {
  const p = s.pa && staat.perId.get(s.pa.id);
  if (!p || p.nietGezien) return null;
  const doos = maak('section', 'pasplaat');
  doos.append(maak('h2', null, "Pa's plaat"), ontdekKaart(p, s.pa));
  return doos;
}

function minihoes(p) {
  const h = maak('div', 'minihoes');
  h.style.backgroundColor = kaftKleur(p.artiest || p.id);
  if (p.hoes || p.hoesFotoId) {
    const img = maak('img');
    img.alt = '';
    img.loading = 'lazy';
    img.onerror = () => img.remove();
    if (p.hoes) img.src = p.hoes;
    else fotoUrl(p.hoesFotoId).then((u) => { if (u) img.src = u; });
    h.append(img);
  } else {
    h.append(maak('span', null, p.titel || p.artiest || ''));
  }
  return h;
}

// Eén stapel: vrij bladeren door grote kaarten.
function renderThema(doos) {
  const platen = stapelPlaten(ontdek.thema);
  const kop = maak('div', 'kopregel themakop');
  const terug = maak('button', 'rond');
  terug.innerHTML = icoon('links');
  terug.setAttribute('aria-label', 'Alle stapels');
  terug.onclick = () => { ontdek.thema = null; renderOntdek(); };
  kop.append(terug, maak('h1', null, themaNaam(ontdek.thema)));
  const rij = maak('div', 'carrousel');
  for (const { p, k } of platen) rij.append(ontdekKaart(p, k));
  const stippen = maak('div', 'kratvoortgang');
  platen.forEach(() => stippen.append(maak('span')));
  const zetStip = () => {
    const breedte = rij.firstElementChild?.offsetWidth || 1;
    const i = Math.max(0, Math.min(platen.length - 1, Math.round(rij.scrollLeft / (breedte + 12))));
    ontdek.index = i;
    [...stippen.children].forEach((st, n) => (st.className = n === i ? 'nu' : ''));
  };
  rij.onscroll = zetStip;
  doos.replaceChildren(kop, rij, stippen);
  const begin = Math.min(ontdek.index, platen.length - 1);
  requestAnimationFrame(() => {
    const kaart = rij.children[begin];
    if (kaart) rij.scrollLeft = kaart.offsetLeft - rij.offsetLeft - (rij.clientWidth - kaart.offsetWidth) / 2;
    zetStip();
  });
}

// De kaart van een plaat: hoes, wie en wat, waarom, waar hij staat, en wat je kunt doen.
function ontdekKaart(p, k) {
  const kaart = maak('article', 'ontdekkaart');
  const vlak = maak('div', 'hoesvlak');
  vlak.style.backgroundColor = kaftKleur(p.artiest || p.id);
  if (p.hoes || p.hoesFotoId) {
    const img = maak('img');
    img.alt = '';
    img.draggable = false;
    img.loading = 'lazy';
    img.onerror = () => img.remove();
    if (p.hoes) img.src = p.hoes;
    else fotoUrl(p.hoesFotoId).then((u) => { if (u) img.src = u; });
    vlak.append(img);
  } else {
    vlak.append(maak('span', 'hoestekst', [p.artiest, p.titel].filter(Boolean).join('\n')));
  }
  const trash = ontdek.thema && themaVan(ontdek.thema).trash;
  if (trash) {
    const prijs = maak('span', 'prijs');
    prijs.hidden = true;
    vlak.append(prijs);
    toonPrijs(p, prijs);
  }
  if (p.ontdekt && weekVan(p.ontdekt) === stapelsNu().week) {
    const b = maak('span', 'gedraaid');
    b.innerHTML = icoon('speel');
    vlak.append(b);
  }
  const info = maak('div', 'info');
  info.append(maak('b', 'titel', p.titel || p.gelezen?.titel || '?'));
  info.append(maak('span', 'wie', [p.artiest || p.gelezen?.artiest, p.jaar].filter(Boolean).join(' · ')));
  const reden = k.reden ?? beoordeel(p, smaakNu(), terugkoppeling(staat.platen)).reden;
  if (reden && !trash) info.append(maak('small', 'reden', reden));
  const labels = maak('div', 'labels');
  for (const s of (p.stijlen?.length ? p.stijlen : p.genres ?? []).slice(0, 3)) labels.append(maak('span', null, s));
  if (labels.childElementCount) info.append(labels);
  info.append(plekKnop(p), sterrenRij(p, { klein: true }));
  const knoppen = maak('div', 'kaartknoppen');
  const details = maak('button', 'knop hoofd');
  details.innerHTML = `${icoon('info')}<span>Details</span>`;
  details.onclick = () => openPlaat(p);
  knoppen.append(details);
  if (kanLuisteren(p)) knoppen.append(luisterKnop(p, { wacht: 600 }));
  info.append(knoppen);
  kaart.append(vlak, info);
  return kaart;
}

// Waar de plaat staat; tikken wijst hem aan in het vak.
function plekKnop(p) {
  const { index, totaal } = plekInVak(p, staat.platen);
  const b = maak('button', 'plek');
  b.innerHTML = icoon('kast');
  b.append(maak('span', null, index >= 0 ? `${vakNaam(p.vakId)} · ${index + 1} van ${totaal}` : vakNaam(p.vakId)));
  b.onclick = (e) => { e.stopPropagation(); openVak(p.vakId, p.id); };
  return b;
}

// Bij Trash or cash: wat hij ongeveer opbrengt (laagste prijs op Discogs).
const euro = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
function toonPrijs(p, el) {
  if (!p.discogsId) return;
  const zet = (pr) => {
    if (pr?.waarde == null) return;
    el.textContent = `vanaf ${pr.munt === 'EUR' ? euro.format(pr.waarde) : `${Math.round(pr.waarde)} ${pr.munt}`}`;
    el.hidden = false;
  };
  if (p.prijs && Date.now() - p.prijs.gekeken < 30 * DAG_MS) {
    zet(p.prijs);
    return;
  }
  const d = discogs();
  if (!d) return;
  d.marktprijs(p.discogsId).then(async (pr) => {
    p.prijs = { ...pr, gekeken: Date.now() };
    await bewaarPlaten([p]);
    zet(p.prijs);
  }).catch(() => {});
}

// ---------- Smaak uit Spotify ----------
async function leesSpotifyData(bestanden) {
  const kaart = $('#smaakWie');
  try {
    kaart.textContent = 'Lezen…';
    const telling = nieuweTelling();
    for (const f of bestanden) {
      if (/\.zip$/i.test(f.name) || f.type.includes('zip')) {
        for (const b of await leesZip(f, isLuisterBestand)) telBestand(telling, b.naam, JSON.parse(await b.tekst()));
      } else if (isLuisterBestand(f.name)) {
        telBestand(telling, f.name, JSON.parse(await f.text()));
      }
    }
    if (!telling.artiesten.size && !telling.kort.length) throw new Error('Geen luistergeschiedenis gevonden');
    const profiel = maakProfiel(telling);
    profiel.stijlen = stijlenUitCollectie(staat.platen, smaakVan(profiel));
    profiel.bron = 'collectie';
    bewaarProfiel(profiel);
    geluid.goed();
    vergeetStapels();
    renderSmaakKaart();
    await bepaalSmaak();
  } catch (fout) {
    renderSmaakKaart();
    meld(fout.message ?? String(fout));
  }
}

// De stijlen van de collectie laten wegen tegen wat je luistert (één vraag aan het model).
async function bepaalSmaak() {
  const profiel = profielNu();
  if (!profiel) return;
  const kanVragen = alsArtifact() || opslag.claude || opslag.openai;
  if (!kanVragen) return;
  const vraagData = smaakVraag(profiel, staat.platen);
  if (!vraagData.stijlen.length) return;
  $('#smaakWie').textContent = 'Smaak bepalen…';
  $('#smaakOpnieuw').disabled = true;
  try {
    const json = await leesSmaak(sleutels(), vraagData, opslag.niveau);
    const stijlen = stijlenUitAntwoord(json, vraagData.stijlen);
    if (!Object.keys(stijlen).length) throw new Error('Geen smaak gevonden');
    bewaarProfiel({ ...profiel, stijlen: { ...profiel.stijlen, ...stijlen }, bron: 'model', bepaald: Date.now() });
    vergeetStapels();
    geluid.goed();
  } catch (fout) {
    meld(fout.message ?? String(fout));
  } finally {
    $('#smaakOpnieuw').disabled = false;
    renderSmaakKaart();
  }
}

function renderSmaakKaart() {
  const p = profielNu();
  $('#smaakOpnieuw').hidden = !p || !(alsArtifact() || opslag.claude || opslag.openai);
  if (!p) {
    $('#smaakWie').textContent = '';
    return;
  }
  const top = p.artiesten.slice(0, 3).map((a) => a[0]).join(', ');
  const stijlen = Object.keys(p.stijlen ?? {}).length;
  $('#smaakWie').textContent = `${p.uren.toLocaleString('nl-NL')} uur · ${top}${stijlen ? ` · ${stijlen} stijlen` : ''}`;
}

// ---------- Playlist van de week ----------
// Van elke plaat uit de stapels één nummer in een vaste privé playlist op Spotify.
// Verversen geeft van elke plaat een ander nummer.
const playlistOpslag = {
  haal() { try { return JSON.parse(localStorage.getItem('lp.playlist')); } catch { return null; } },
  bewaar(p) { try { localStorage.setItem('lp.playlist', JSON.stringify(p)); } catch { /* alleen voor nu */ } },
};
const albumNummers = new Map();
let playlistBezig = null;

function playlistBalk() {
  if (alsArtifact()) return null;
  const pl = playlistOpslag.haal();
  const balk = maak('div', 'playlistbalk');
  const week = stapelsNu().week;
  if (playlistBezig) {
    const b = maak('div', 'playlistknop bezig');
    b.innerHTML = icoon('luister');
    b.append(maak('b', null, PLAYLIST_NAAM), maak('small', null, playlistBezig));
    balk.append(b);
    return balk;
  }
  if (pl?.id && pl.week === week && pl.nummers?.length) {
    const a = maak('a', 'playlistknop');
    a.href = `https://open.spotify.com/playlist/${pl.id}`;
    a.target = '_blank';
    a.rel = 'noopener';
    a.innerHTML = icoon('luister');
    a.append(maak('b', null, PLAYLIST_NAAM), maak('small', null, `${pl.nummers.length} nummers`));
    const ververs = maak('button', 'rond');
    ververs.innerHTML = icoon('opnieuw');
    ververs.setAttribute('aria-label', 'Andere nummers');
    ververs.onclick = () => maakWeekPlaylist(true).catch((e) => meld(e.message));
    balk.append(a, ververs);
  } else {
    const b = maak('button', 'playlistknop');
    b.innerHTML = icoon('luister');
    b.append(maak('b', null, PLAYLIST_NAAM), maak('small', null, 'Naar Spotify'));
    b.onclick = () => maakWeekPlaylist().catch((e) => meld(e.message));
    balk.append(b);
  }
  return balk;
}

function zetPlaylistStand(tekst) {
  playlistBezig = tekst;
  if (document.querySelector('#ontdek.actief') && !ontdek.thema) renderOntdek();
}

async function maakWeekPlaylist(ververs = false) {
  const sp = spotify();
  if (!sp || playlistBezig) return;
  if (!sp.magPlaylist) {
    location.href = await sp.begin(redirectVoor(location), 'playlist');
    return;
  }
  try {
    const stapels = stapelsNu();
    let pl = playlistOpslag.haal();
    if (!pl || pl.week !== stapels.week) pl = { id: pl?.id ?? null, week: stapels.week, keuzes: {}, voorkeur: {} };
    const platen = platenVanDeWeek(stapels).map(({ id }) => staat.perId.get(id)).filter((p) => p && kanLuisteren(p));
    const lijst = [];
    for (const [i, p] of platen.entries()) {
      zetPlaylistStand(`${i + 1} van ${platen.length}`);
      const l = await vindLuister(p);
      if (!l?.album) continue;
      if (!albumNummers.has(l.album)) albumNummers.set(l.album, await sp.nummers(l.album).catch(() => []));
      const nummers = albumNummers.get(l.album);
      if (nummers.length) lijst.push({ id: p.id, p, nummers });
    }
    if (!lijst.length) throw new Error('Geen platen van deze week op Spotify gevonden');
    // Eén vraag aan het model: per plaat de nummers op volgorde.
    const vragen = lijst.filter((x) => !pl.voorkeur[x.id] && x.nummers.length > 1);
    if (vragen.length && (opslag.claude || opslag.openai)) {
      zetPlaylistStand('Nummers kiezen…');
      try {
        const json = await leesNummers(sleutels(), nummerVraag(vragen), (profielNu()?.artiesten ?? []).slice(0, 40).map((a) => a[0]), opslag.niveau);
        Object.assign(pl.voorkeur, voorkeurUitAntwoord(json, vragen));
      } catch {
        // Zonder model: de volgorde van het album.
      }
    }
    const gekozen = [];
    for (const x of lijst) {
      const gehad = pl.keuzes[x.id] ?? [];
      const huidig = gehad[gehad.length - 1];
      if (!ververs && huidig && x.nummers.some((n) => n.id === huidig)) {
        gekozen.push(huidig);
        continue;
      }
      const k = kiesNummer(x.nummers, { voorkeur: pl.voorkeur[x.id] ?? [], gehad });
      pl.keuzes[x.id] = k.opnieuw ? [k.id] : [...gehad, k.id];
      gekozen.push(k.id);
    }
    zetPlaylistStand('Naar Spotify…');
    const inhoud = { naam: PLAYLIST_NAAM, tekst: beschrijving(stapels.week, gekozen.length), nummers: gekozen };
    try {
      if (!pl.id) throw Object.assign(new Error('nieuw'), { weg: true });
      await sp.zetPlaylist(pl.id, inhoud);
    } catch (fout) {
      if (!fout.weg) throw fout;
      pl.id = await sp.maakPlaylist(inhoud.naam, inhoud.tekst);
      await sp.zetPlaylist(pl.id, inhoud);
    }
    pl.nummers = gekozen;
    pl.bijgewerkt = Date.now();
    playlistOpslag.bewaar(pl);
    geluid.goed();
  } finally {
    zetPlaylistStand(null);
  }
}

// Pas starten als alles hierboven bestaat: ook wat onder de start staat.
start();
