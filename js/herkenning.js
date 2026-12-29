// Beeldherkenning van ruggen en hoezen via de Claude API of de OpenAI API, rechtstreeks vanuit de browser.
// De SDK wordt pas geladen bij de eerste foto, zodat de app ook zonder netwerk opent.
// Als artifact gaat de vraag via Claude zelf (capaciteit "sample"): geen API-sleutel nodig.
import { alsArtifact, capaciteit } from './omgeving.js';
import { SOORTEN, voegSamen } from './ruggen.js';

// Hoe grondig (en duur) de herkenning is; te kiezen in Instellingen.
// Alleen modellen met een terugval bij een weigering krijgen die mee.
export const NIVEAUS = {
  zuinig: { model: 'claude-haiku-5-5', effort: 'medium', terugval: false },
  gebalanceerd: { model: 'claude-sonnet-5-5', effort: 'medium', terugval: true },
  beste: { model: 'claude-opus-5-5', effort: 'medium', terugval: true },
};
const SDK_URL = 'https://esm.sh/@anthropic-ai/sdk@1.23.0';

// Modellen van OpenAI (Responses API), te kiezen naast de Claude-niveaus.
export const OPENAI_MODELLEN = {
  'gpt-6-luna': { naam: 'GPT-6 Luna', effort: 'medium' },
  'gpt-6.1-terra': { naam: 'GPT-6.1 Terra', effort: 'medium' },
  'gpt-6.2-sol': { naam: 'GPT-6.2 Sol', effort: 'medium' },
  'gpt-6.3-astra': { naam: 'GPT-6.3 Astra', effort: 'medium' },
};
const OPENAI_URL = 'https://api.openai.com/v1/responses';

export function aanbiederVan(niveau) {
  return niveau in OPENAI_MODELLEN ? 'openai' : 'claude';
}

// Prijzen in dollar per miljoen tokens: invoer, gelezen uit de cache, uitvoer.
// Bronnen: de prijspagina's van Anthropic en OpenAI (standaard, december 2026).
export const PRIJZEN = {
  'claude-haiku-5-5': [0.1, 0.01, 0.5],
  'claude-sonnet-5-5': [2, 0.2, 10],
  'claude-opus-5-5': [4, 0.4, 20],
  'gpt-6-luna': [0.1, 0.01, 0.5],
  'gpt-6.1-terra': [1, 0.05, 5],
  'gpt-6.2-sol': [2, 0.1, 10],
  'gpt-6.3-astra': [8, 0.4, 40],
};

// Een gemiddeld vak, voor de schatting per vak in Instellingen: ongeveer 20.000
// tokens invoer (foto's en opdracht) en 6.000 tokens uitvoer (antwoord en nadenken).
export const VAK_TOKENS = { invoer: 20000, uitvoer: 6000 };

// Geschatte kosten van één vak als tekst in dollars, of null bij een onbekend model.
export function kostenPerVak(model) {
  const sleutel = Object.keys(PRIJZEN).sort((a, b) => b.length - a.length).find((k) => String(model ?? '').startsWith(k));
  if (!sleutel) return null;
  const [invoer, , uitvoer] = PRIJZEN[sleutel];
  const dollar = (VAK_TOKENS.invoer * invoer + VAK_TOKENS.uitvoer * uitvoer) / 1e6;
  return `$${dollar.toFixed(dollar < 0.01 ? 3 : 2).replace('.', ',')}`;
}

// Kosten van één antwoord uit het gemelde gebruik. Claude telt cache apart van
// input_tokens; OpenAI telt de gecachte tokens mee in input_tokens.
export function kostenVan(model, usage = {}) {
  const sleutel = Object.keys(PRIJZEN).sort((a, b) => b.length - a.length).find((k) => String(model ?? '').startsWith(k));
  const uitvoer = usage.output_tokens ?? 0;
  let gewoon;
  let cache;
  let schrijf = 0;
  if (usage.input_tokens_details) {
    cache = usage.input_tokens_details.cached_tokens ?? 0;
    gewoon = (usage.input_tokens ?? 0) - cache;
  } else {
    cache = usage.cache_read_input_tokens ?? 0;
    schrijf = usage.cache_creation_input_tokens ?? 0;
    gewoon = usage.input_tokens ?? 0;
  }
  const invoer = gewoon + cache + schrijf;
  if (!sleutel) return { model: model ?? '?', invoer, uitvoer, dollar: null };
  const [p, pc, pu] = PRIJZEN[sleutel];
  const dollar = (gewoon * p + cache * pc + schrijf * p * 1.25 + uitvoer * pu) / 1e6;
  return { model: sleutel, invoer, uitvoer, dollar };
}

// Wie de kosten bijhoudt (de app); krijgt per antwoord { model, soort, invoer, uitvoer, dollar }.
let kostenTeller = null;
export function zetKostenTeller(fn) {
  kostenTeller = fn;
}
function meldKosten(model, usage, soort) {
  if (!kostenTeller || !usage) return;
  try {
    kostenTeller({ ...kostenVan(model, usage), soort, tijd: Date.now() });
  } catch {
    // Bijhouden mag de herkenning nooit breken.
  }
}

let doeFetch = null;
// Voor tests: een nagebootste fetch gebruiken (null = de echte).
export function zetFetch(f) {
  doeFetch = f;
}

let laadSdk = () => import(SDK_URL);

// Voor tests: een nagebootste SDK gebruiken.
export function zetSdkLader(lader) {
  laadSdk = lader;
}

const LEESBAARHEID = ['goed', 'matig', 'onleesbaar'];

export const RUGGEN_SCHEMA = {
  type: 'object',
  properties: {
    ruggen: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          x_links: { type: 'integer' },
          x_rechts: { type: 'integer' },
          tekst: { type: 'string' },
          artiest: { type: 'string' },
          titel: { type: 'string' },
          catalogusnummer: { type: 'string' },
          label: { type: 'string' },
          jaar: { type: 'string' },
          genre: { type: 'string' },
          leesbaarheid: { type: 'string', enum: LEESBAARHEID },
        },
        required: ['x_links', 'x_rechts', 'tekst', 'artiest', 'titel', 'catalogusnummer', 'label', 'jaar', 'genre', 'leesbaarheid'],
        additionalProperties: false,
      },
    },
  },
  required: ['ruggen'],
  additionalProperties: false,
};

// Antwoord per genummerde strook (zie rugStroken in beeld.js).
const LEZING = {
  tekst: { type: 'string' },
  artiest: { type: 'string' },
  titel: { type: 'string' },
  catalogusnummer: { type: 'string' },
  label: { type: 'string' },
  jaar: { type: 'string' },
  genre: { type: 'string' },
  leesbaarheid: { type: 'string', enum: LEESBAARHEID },
};
export const STROKEN_SCHEMA = {
  type: 'object',
  properties: {
    stroken: {
      type: 'array',
      items: {
        type: 'object',
        properties: { nr: { type: 'integer' }, soort: { type: 'string', enum: SOORTEN }, ...LEZING },
        required: ['nr', 'soort', ...Object.keys(LEZING)],
        additionalProperties: false,
      },
    },
  },
  required: ['stroken'],
  additionalProperties: false,
};

export const HOES_SCHEMA = {
  type: 'object',
  properties: {
    artiest: { type: 'string' },
    titel: { type: 'string' },
    label: { type: 'string' },
    catalogusnummer: { type: 'string' },
    jaar: { type: 'string' },
    genre: { type: 'string' },
    zekerheid: { type: 'string', enum: ['hoog', 'middel', 'laag'] },
  },
  required: ['artiest', 'titel', 'label', 'catalogusnummer', 'jaar', 'genre', 'zekerheid'],
  additionalProperties: false,
};

const JAAR_GENRE = 'the original release year and the main Discogs genre (Rock, Pop, Jazz, Electronic, Classical, Funk / Soul, Hip Hop, Reggae, Blues, Folk, World, & Country, Latin, Stage & Screen, Non-Music) from your knowledge of this release; "" if unsure.';

// Wat er op de foto staat: LP's of cd's. De opdracht aan het model verschilt daarin.
const DRAGER = {
  lp: {
    rij: 'vinyl LP records standing side by side in a shelf',
    rug: 'record spine',
    ding: 'record',
    schuin: 'Records often lean, so the spines are slanted: measure x_links and x_rechts at the vertical middle of the image.',
    tip: 'Many spines show only a catalogue number and label: still list them, with leesbaarheid "matig" if artist and title are unclear.',
    hoes: 'the front cover, back cover or label of a vinyl record',
  },
  cd: {
    rij: 'CDs in jewel cases or digipaks standing side by side on a shelf',
    rug: 'CD spine',
    ding: 'CD',
    schuin: 'CD spines are narrow (about 1 cm, a slim case even less): look closely for the thin gaps between cases. If the cases are slanted, measure x_links and x_rechts at the vertical middle of the image.',
    tip: 'The text on a CD spine is small and usually runs along the spine; some spines show only a catalogue number: still list them, with leesbaarheid "matig" if artist and title are unclear.',
    hoes: 'the front of the booklet, the back of the case (tray card) or the disc of a CD',
  },
};
const dragerVan = (formaat) => DRAGER[formaat] ?? DRAGER.lp;

export function ruggenPrompt(breedte, hoogte, formaat = 'lp') {
  const d = dragerVan(formaat);
  return `This photo (${breedte} x ${hoogte} px) shows the spines of ${d.rij}.
List every ${d.rug} from left to right.
For each spine:
- x_links and x_rechts: the left and right edge of the spine, in absolute pixel coordinates of this image.
- tekst: all text you can read on the spine, verbatim.
- artiest and titel: your best reading of the artist and the album title ("" if unknown).
- catalogusnummer and label: if printed on the spine, else "".
- jaar and genre: ${JAAR_GENRE}
- leesbaarheid: "goed" when artist and title are clearly readable; "matig" when they are partly readable or you completed them from your knowledge of real releases; "onleesbaar" when the spine is worn, blank or too small to read.
${d.schuin}
${d.tip}
Ignore ${d.ding}s lying flat, covers facing the camera and anything that is not a spine standing in the row.
Skip a spine at the image edge unless more than half of it is visible. Never invent a title that is not supported by what is visible.`;
}

export function strokenPrompt(aantal, formaat = 'lp') {
  const d = dragerVan(formaat);
  return `The first image is a photo of ${d.rij}.
The second image shows the same photo cut into ${aantal} numbered strips, one per detected ${d.rug}, from left to right in the photo.
Each strip is straightened and turned a quarter: the top of the spine is on the left, the left side of the spine is at the bottom of the strip.
The cuts were made by an edge detector, so a strip can show part of a spine, a bit of a neighbour, or something that is not a ${d.ding}.

Give at least one entry for every strip number from 1 to ${aantal}, in order:
- soort "plaat" when the strip shows a ${d.rug}; "deel_van_vorige" when it is the same ${d.ding} as the strip before it (the spine was cut in two); "geen_plaat" for the shelf, wall, floor or a gap, and for a spine at the edge of the photo of which less than half is visible.
- If one strip clearly shows two or more spines, give one entry per spine with the same nr, from the bottom of the strip to the top.
- tekst: all text you can read on that spine, verbatim.
- artiest and titel: your best reading of the artist and album title ("" if unknown). Use the photo for colours and context.
- catalogusnummer and label: if printed on the spine, else "".
- jaar and genre: ${JAAR_GENRE}
- leesbaarheid: "goed" when artist and title are clearly readable; "matig" when partly readable or completed from your knowledge of real releases; "onleesbaar" when worn, blank or too small.
Never invent a title that is not supported by what is visible. Fill every field; use "" for unknown text.`;
}

export function hoesPrompt(formaat = 'lp') {
  return `This photo shows ${dragerVan(formaat).hoes}.
Identify the release: artist, album title, record label, catalogue number and year, as far as visible or certain.
genre: ${JAAR_GENRE}
Use "" for anything you cannot determine. zekerheid is how sure you are of artist and title.`;
}

export const HOES_PROMPT = hoesPrompt('lp');

// Een foto met liggende ruggen: welke kant moet hij op om ze rechtop te zetten?
export const DRAAI_SCHEMA = {
  type: 'object',
  properties: { draai: { type: 'string', enum: ['rechtsom', 'linksom'] } },
  required: ['draai'],
  additionalProperties: false,
};

export function draaiPrompt(formaat = 'lp') {
  const d = dragerVan(formaat);
  return `This photo shows ${d.rij}, but the photo is turned a quarter: the spines lie horizontally.
Which way must the photo be turned so that the spines stand upright, as someone standing in front of the shelf sees them?
draai: "rechtsom" to turn the photo 90 degrees clockwise, "linksom" to turn it 90 degrees counter-clockwise.
Judge by the shelf or rack (its bottom belongs at the bottom) and by the text on the spines: after turning, most spine text should read from top to bottom.`;
}

// Geeft 'rechtsom' of 'linksom'. beeld: een kleine JPEG van de foto zoals hij binnenkwam.
export async function leesDraai(apiSleutel, beeld, niveau = 'beste', formaat = 'lp') {
  const tekst = draaiPrompt(formaat);
  const json = alsArtifact()
    ? await vraagViaArtifact(beeld, tekst, DRAAI_SCHEMA)
    : await vraag(apiSleutel, [{ beeld: beeld.base64 }, { tekst }], DRAAI_SCHEMA, niveau, 'ruggen');
  return json?.draai === 'rechtsom' ? 'rechtsom' : 'linksom';
}

// Haalt de JSON uit het antwoord, of geeft een duidelijke fout.
export function leesAntwoord(antwoord) {
  if (antwoord.stop_reason === 'refusal') throw new Error('Herkenning geweigerd');
  if (antwoord.stop_reason === 'max_tokens') throw new Error('Antwoord afgebroken');
  const blok = (antwoord.content ?? []).find((b) => b.type === 'text');
  if (!blok) throw new Error('Leeg antwoord');
  return JSON.parse(blok.text);
}

// Als artifact: de vraag via Claude zelf, met het schema in de opdracht.
async function vraagViaArtifact(beelden, tekst, schema) {
  const lijst = Array.isArray(beelden) ? beelden : [beelden];
  const sample = await capaciteit('sample');
  if (!sample) throw new Error('Herkenning is hier niet beschikbaar');
  const grenzen = lijst.length ? await sample.limits?.() : null;
  if (grenzen && !grenzen.images) throw new Error('Foto\'s worden hier niet ondersteund');
  const opdracht = `${tekst}\n\nAnswer with only a JSON object that matches this JSON schema, nothing else:\n${JSON.stringify(schema)}`;
  try {
    const opties = { modelTier: 'default', cache: false };
    if (lijst.length) opties.images = lijst.map((b) => b.blob);
    return await sample.json(opdracht, opties);
  } catch (fout) {
    if (fout?.code === 'not_granted') throw new Error('Geen toestemming voor herkenning');
    if (fout?.code === 'rate_limited') throw new Error('Even te veel verzoeken, probeer zo opnieuw');
    throw new Error(fout?.message ?? String(fout));
  }
}

// De parameters van één verzoek voor het gekozen niveau.
export function verzoekVoor(niveau, inhoud, schema) {
  const n = NIVEAUS[niveau] ?? NIVEAUS.beste;
  const verzoek = {
    model: n.model,
    max_tokens: 16000,
    output_config: { effort: n.effort, format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: inhoud }],
  };
  if (n.terugval) {
    verzoek.betas = ['server-side-fallback-2026-07-01'];
    verzoek.fallbacks = 'default';
  }
  return verzoek;
}

// Een sleutel voor de aanbieder: los meegegeven (Claude) of { claude, openai }.
function sleutelVoor(sleutels, aanbieder) {
  if (typeof sleutels === 'string' || sleutels == null) return aanbieder === 'claude' ? sleutels ?? '' : '';
  return sleutels[aanbieder] ?? '';
}

// Delen van een vraag: { beeld: base64 } of { tekst }.
async function vraag(sleutels, delen, schema, niveau, soort) {
  if (aanbiederVan(niveau) === 'openai') return vraagOpenAI(sleutelVoor(sleutels, 'openai'), delen, schema, niveau, soort);
  const apiSleutel = sleutelVoor(sleutels, 'claude');
  if (!apiSleutel) throw new Error('Geen Claude API-sleutel ingesteld');
  const { default: Anthropic } = await laadSdk();
  const client = new Anthropic({ apiKey: apiSleutel, dangerouslyAllowBrowser: true });
  const inhoud = delen.map((d) => (d.beeld != null ? beeldBlok(d.beeld) : { type: 'text', text: d.tekst }));
  try {
    const antwoord = await client.beta.messages.create(verzoekVoor(niveau, inhoud, schema));
    meldKosten(antwoord.model ?? (NIVEAUS[niveau] ?? NIVEAUS.beste).model, antwoord.usage, soort);
    return leesAntwoord(antwoord);
  } catch (fout) {
    if (Anthropic.AuthenticationError && fout instanceof Anthropic.AuthenticationError) {
      throw new Error('Claude API-sleutel klopt niet');
    }
    if (Anthropic.RateLimitError && fout instanceof Anthropic.RateLimitError) {
      throw new Error('Even te veel verzoeken, probeer zo opnieuw');
    }
    throw fout;
  }
}

export function openaiVerzoek(model, delen, schema) {
  return {
    model,
    input: [{
      role: 'user',
      content: delen.map((d) => (d.beeld != null
        ? { type: 'input_image', image_url: `data:image/jpeg;base64,${d.beeld}`, detail: 'high' }
        : { type: 'input_text', text: d.tekst })),
    }],
    reasoning: { effort: OPENAI_MODELLEN[model]?.effort ?? 'medium' },
    text: { format: { type: 'json_schema', name: 'antwoord', strict: true, schema } },
    max_output_tokens: 16000,
    store: false,
  };
}

// Haalt de JSON uit een antwoord van de Responses API, of geeft een duidelijke fout.
export function leesOpenAI(json) {
  if (json.status === 'incomplete') {
    throw new Error(json.incomplete_details?.reason === 'max_output_tokens' ? 'Antwoord afgebroken' : 'Antwoord onvolledig');
  }
  const delen = (json.output ?? []).filter((o) => o.type === 'message').flatMap((o) => o.content ?? []);
  if (delen.some((c) => c.type === 'refusal')) throw new Error('Herkenning geweigerd');
  const tekst = delen.find((c) => c.type === 'output_text')?.text;
  if (!tekst) throw new Error('Leeg antwoord');
  return JSON.parse(tekst);
}

async function vraagOpenAI(apiSleutel, delen, schema, model, soort) {
  if (!apiSleutel) throw new Error('Geen OpenAI API-sleutel ingesteld');
  let r;
  try {
    r = await (doeFetch ?? globalThis.fetch)(OPENAI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiSleutel}` },
      body: JSON.stringify(openaiVerzoek(model, delen, schema)),
    });
  } catch {
    throw new Error('Geen verbinding met OpenAI');
  }
  const json = await r.json().catch(() => ({}));
  if (!r.ok) {
    const fout = json.error ?? {};
    if (r.status === 401) throw new Error('OpenAI API-sleutel klopt niet');
    if (fout.code === 'insufficient_quota') throw new Error('Geen tegoed meer bij OpenAI');
    if (r.status === 429) throw new Error('Even te veel verzoeken, probeer zo opnieuw');
    throw new Error(`OpenAI: ${fout.message ?? r.status}`);
  }
  meldKosten(json.model ?? model, json.usage, soort);
  return leesOpenAI(json);
}

function beeldBlok(base64) {
  return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64 } };
}

// Leest de ruggen op een foto (beeld: blob, base64, breedte, hoogte). Geeft ruggen van links naar rechts.
// Met stroken ({blad, ruggen}: de ruggen die de foto zelf liet zien) leest het model
// per strook en komen de plekken uit de foto; anders zoekt het model zelf de ruggen.
export async function leesRuggen(apiSleutel, beeld, niveau = 'beste', stroken = null, formaat = 'lp') {
  if (stroken?.ruggen?.length >= 3) return leesStroken(apiSleutel, beeld, niveau, stroken, formaat);
  const tekst = ruggenPrompt(beeld.breedte, beeld.hoogte, formaat);
  const json = alsArtifact()
    ? await vraagViaArtifact(beeld, tekst, RUGGEN_SCHEMA)
    : await vraag(apiSleutel, [{ beeld: beeld.base64 }, { tekst }], RUGGEN_SCHEMA, niveau, 'ruggen');
  return schoonRuggen(json?.ruggen ?? [], beeld.breedte);
}

async function leesStroken(apiSleutel, foto, niveau, { blad, ruggen, overzicht }, formaat = 'lp') {
  const beeld = overzicht ?? foto;
  const tekst = strokenPrompt(ruggen.length, formaat);
  const json = alsArtifact()
    ? await vraagViaArtifact([beeld, blad], tekst, STROKEN_SCHEMA)
    : await vraag(apiSleutel, [{ beeld: beeld.base64 }, { beeld: blad.base64 }, { tekst }], STROKEN_SCHEMA, niveau, 'ruggen');
  return voegSamen(ruggen, json?.stroken ?? []);
}

// Coördinaten binnen de foto houden en de ruggen op volgorde zetten.
export function schoonRuggen(ruggen, breedte) {
  return ruggen
    .map((r) => {
      const a = Math.max(0, Math.min(breedte, Math.round(r.x_links)));
      const b = Math.max(0, Math.min(breedte, Math.round(r.x_rechts)));
      return { ...r, x_links: Math.min(a, b), x_rechts: Math.max(a, b) };
    })
    .sort((p, q) => p.x_links - q.x_links);
}

export async function leesHoes(apiSleutel, beeld, niveau = 'beste', formaat = 'lp') {
  const tekst = hoesPrompt(formaat);
  if (alsArtifact()) return vraagViaArtifact(beeld, tekst, HOES_SCHEMA);
  return vraag(apiSleutel, [{ beeld: beeld.base64 }, { tekst }], HOES_SCHEMA, niveau, 'hoes');
}

// ---------- Smaak ----------
export const SMAAK_SCHEMA = {
  type: 'object',
  properties: {
    stijlen: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stijl: { type: 'string' },
          gewicht: { type: 'number' },
          zoals: { type: 'array', items: { type: 'string' } },
        },
        required: ['stijl', 'gewicht', 'zoals'],
        additionalProperties: false,
      },
    },
  },
  required: ['stijlen'],
  additionalProperties: false,
};

export function smaakPrompt({ artiesten, stijlen }) {
  return `These are the artists someone listens to most on Spotify, with hours listened (recent listening counts more). Their taste is eclectic.
${artiesten.join('\n')}

Their vinyl collection, mostly inherited, is tagged with these Discogs genres and styles:
${stijlen.join('\n')}

For every genre and style in that list, estimate how much this person would enjoy records in it, as gewicht from -1 (would not like it) through 0 (no idea) to 1 (loves it). Judge each style on its own. In zoals, name up to two artists from their listening list that show why, or none. Use the style names exactly as written.`;
}

// De smaak per stijl uit de meest geluisterde artiesten. Alleen tekst, geen foto.
export async function leesSmaak(sleutels, vraagData, niveau = 'gebalanceerd') {
  const tekst = smaakPrompt(vraagData);
  if (alsArtifact()) return vraagViaArtifact([], tekst, SMAAK_SCHEMA);
  return vraag(sleutels, [{ tekst }], SMAAK_SCHEMA, niveau, 'smaak');
}

// ---------- Nummers voor de playlist ----------
export const NUMMERS_SCHEMA = {
  type: 'object',
  properties: {
    albums: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, nummers: { type: 'array', items: { type: 'string' } } },
        required: ['id', 'nummers'],
        additionalProperties: false,
      },
    },
  },
  required: ['albums'],
  additionalProperties: false,
};

export function nummersPrompt(albums, smaak) {
  return `Make a playlist from someone's own record collection: one song per album. Their taste (most played artists on Spotify): ${smaak.join(', ')}.

For each album below, rank up to five of its tracks, best first: the songs that are the strongest and best known, and that suit this listener. Skip intros, interludes and short fragments. Use the track names exactly as given and return each album with its id.

${albums.map((a) => `id ${a.id}: ${a.album}\n${a.nummers.map((n) => `- ${n}`).join('\n')}`).join('\n\n')}`;
}

export async function leesNummers(sleutels, albums, smaak, niveau = 'gebalanceerd') {
  const tekst = nummersPrompt(albums, smaak);
  if (alsArtifact()) return vraagViaArtifact([], tekst, NUMMERS_SCHEMA);
  return vraag(sleutels, [{ tekst }], NUMMERS_SCHEMA, niveau, 'smaak');
}
