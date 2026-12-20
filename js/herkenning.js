// Beeldherkenning van ruggen en hoezen via de Claude API, rechtstreeks vanuit de browser.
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

export function ruggenPrompt(breedte, hoogte) {
  return `This photo (${breedte} x ${hoogte} px) shows the spines of vinyl LP records standing side by side in a shelf.
List every record spine from left to right.
For each spine:
- x_links and x_rechts: the left and right edge of the spine, in absolute pixel coordinates of this image.
- tekst: all text you can read on the spine, verbatim.
- artiest and titel: your best reading of the artist and the album title ("" if unknown).
- catalogusnummer and label: if printed on the spine, else "".
- jaar and genre: ${JAAR_GENRE}
- leesbaarheid: "goed" when artist and title are clearly readable; "matig" when they are partly readable or you completed them from your knowledge of real releases; "onleesbaar" when the spine is worn, blank or too small to read.
Records often lean, so the spines are slanted: measure x_links and x_rechts at the vertical middle of the image.
Many spines show only a catalogue number and label: still list them, with leesbaarheid "matig" if artist and title are unclear.
Ignore records lying flat, covers facing the camera and anything that is not a spine standing in the row.
Skip a spine at the image edge unless more than half of it is visible. Never invent a title that is not supported by what is visible.`;
}

export function strokenPrompt(aantal) {
  return `The first image is a photo of vinyl LP records standing side by side in a shelf.
The second image shows the same photo cut into ${aantal} numbered strips, one per detected record spine, from left to right in the photo.
Each strip is straightened and turned a quarter: the top of the spine is on the left, the left side of the spine is at the bottom of the strip.
The cuts were made by an edge detector, so a strip can show part of a spine, a bit of a neighbour, or something that is not a record.

Give at least one entry for every strip number from 1 to ${aantal}, in order:
- soort "plaat" when the strip shows a record spine; "deel_van_vorige" when it is the same record as the strip before it (the spine was cut in two); "geen_plaat" for the shelf, wall, floor or a gap, and for a spine at the edge of the photo of which less than half is visible.
- If one strip clearly shows two or more spines, give one entry per spine with the same nr, from the bottom of the strip to the top.
- tekst: all text you can read on that spine, verbatim.
- artiest and titel: your best reading of the artist and album title ("" if unknown). Use the photo for colours and context.
- catalogusnummer and label: if printed on the spine, else "".
- jaar and genre: ${JAAR_GENRE}
- leesbaarheid: "goed" when artist and title are clearly readable; "matig" when partly readable or completed from your knowledge of real releases; "onleesbaar" when worn, blank or too small.
Never invent a title that is not supported by what is visible. Fill every field; use "" for unknown text.`;
}

export const HOES_PROMPT = `This photo shows the front cover, back cover or label of a vinyl record.
Identify the release: artist, album title, record label, catalogue number and year, as far as visible or certain.
genre: ${JAAR_GENRE}
Use "" for anything you cannot determine. zekerheid is how sure you are of artist and title.`;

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
  const grenzen = await sample.limits?.();
  if (grenzen && !grenzen.images) throw new Error('Foto\'s worden hier niet ondersteund');
  const opdracht = `${tekst}\n\nAnswer with only a JSON object that matches this JSON schema, nothing else:\n${JSON.stringify(schema)}`;
  try {
    return await sample.json(opdracht, { images: lijst.map((b) => b.blob), modelTier: 'default', cache: false });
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

async function vraag(apiSleutel, inhoud, schema, niveau) {
  if (!apiSleutel) throw new Error('Geen Claude API-sleutel ingesteld');
  const { default: Anthropic } = await laadSdk();
  const client = new Anthropic({ apiKey: apiSleutel, dangerouslyAllowBrowser: true });
  try {
    const antwoord = await client.beta.messages.create(verzoekVoor(niveau, inhoud, schema));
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

function beeldBlok(base64) {
  return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: base64 } };
}

// Leest de ruggen op een foto (beeld: blob, base64, breedte, hoogte). Geeft ruggen van links naar rechts.
// Met stroken ({blad, ruggen}: de ruggen die de foto zelf liet zien) leest het model
// per strook en komen de plekken uit de foto; anders zoekt het model zelf de ruggen.
export async function leesRuggen(apiSleutel, beeld, niveau = 'beste', stroken = null) {
  if (stroken?.ruggen?.length >= 3) return leesStroken(apiSleutel, beeld, niveau, stroken);
  const tekst = ruggenPrompt(beeld.breedte, beeld.hoogte);
  const json = alsArtifact()
    ? await vraagViaArtifact(beeld, tekst, RUGGEN_SCHEMA)
    : await vraag(apiSleutel, [beeldBlok(beeld.base64), { type: 'text', text: tekst }], RUGGEN_SCHEMA, niveau);
  return schoonRuggen(json?.ruggen ?? [], beeld.breedte);
}

async function leesStroken(apiSleutel, foto, niveau, { blad, ruggen, overzicht }) {
  const beeld = overzicht ?? foto;
  const tekst = strokenPrompt(ruggen.length);
  const json = alsArtifact()
    ? await vraagViaArtifact([beeld, blad], tekst, STROKEN_SCHEMA)
    : await vraag(apiSleutel, [beeldBlok(beeld.base64), beeldBlok(blad.base64), { type: 'text', text: tekst }], STROKEN_SCHEMA, niveau);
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

export async function leesHoes(apiSleutel, beeld, niveau = 'beste') {
  if (alsArtifact()) return vraagViaArtifact(beeld, HOES_PROMPT, HOES_SCHEMA);
  return vraag(apiSleutel, [beeldBlok(beeld.base64), { type: 'text', text: HOES_PROMPT }], HOES_SCHEMA, niveau);
}
