// Beeldherkenning van ruggen en hoezen via de Claude API, rechtstreeks vanuit de browser.
// De SDK wordt pas geladen bij de eerste foto, zodat de app ook zonder netwerk opent.

export const MODEL = 'claude-opus-5-5';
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
          leesbaarheid: { type: 'string', enum: LEESBAARHEID },
        },
        required: ['x_links', 'x_rechts', 'tekst', 'artiest', 'titel', 'catalogusnummer', 'label', 'leesbaarheid'],
        additionalProperties: false,
      },
    },
  },
  required: ['ruggen'],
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
    zekerheid: { type: 'string', enum: ['hoog', 'middel', 'laag'] },
  },
  required: ['artiest', 'titel', 'label', 'catalogusnummer', 'jaar', 'zekerheid'],
  additionalProperties: false,
};

export function ruggenPrompt(breedte, hoogte) {
  return `This photo (${breedte} x ${hoogte} px) shows the spines of vinyl LP records standing side by side in a shelf.
List every record spine from left to right.
For each spine:
- x_links and x_rechts: the left and right edge of the spine, in absolute pixel coordinates of this image.
- tekst: all text you can read on the spine, verbatim.
- artiest and titel: your best reading of the artist and the album title ("" if unknown).
- catalogusnummer and label: if printed on the spine, else "".
- leesbaarheid: "goed" when artist and title are clearly readable; "matig" when they are partly readable or you completed them from your knowledge of real releases; "onleesbaar" when the spine is worn, blank or too small to read.
Skip a spine at the image edge unless more than half of it is visible. Never invent a title that is not supported by what is visible.`;
}

export const HOES_PROMPT = `This photo shows the front cover, back cover or label of a vinyl record.
Identify the release: artist, album title, record label, catalogue number and year, as far as visible or certain.
Use "" for anything you cannot determine. zekerheid is how sure you are of artist and title.`;

// Haalt de JSON uit het antwoord, of geeft een duidelijke fout.
export function leesAntwoord(antwoord) {
  if (antwoord.stop_reason === 'refusal') throw new Error('Herkenning geweigerd');
  if (antwoord.stop_reason === 'max_tokens') throw new Error('Antwoord afgebroken');
  const blok = (antwoord.content ?? []).find((b) => b.type === 'text');
  if (!blok) throw new Error('Leeg antwoord');
  return JSON.parse(blok.text);
}

async function vraag(apiSleutel, inhoud, schema) {
  if (!apiSleutel) throw new Error('Geen Claude API-sleutel ingesteld');
  const { default: Anthropic } = await laadSdk();
  const client = new Anthropic({ apiKey: apiSleutel, dangerouslyAllowBrowser: true });
  try {
    const antwoord = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: inhoud }],
    });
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

// Leest de ruggen op een foto. Geeft ruggen van links naar rechts.
export async function leesRuggen(apiSleutel, base64, breedte, hoogte) {
  const json = await vraag(
    apiSleutel,
    [beeldBlok(base64), { type: 'text', text: ruggenPrompt(breedte, hoogte) }],
    RUGGEN_SCHEMA,
  );
  return schoonRuggen(json.ruggen ?? [], breedte);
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

export async function leesHoes(apiSleutel, base64) {
  return vraag(apiSleutel, [beeldBlok(base64), { type: 'text', text: HOES_PROMPT }], HOES_SCHEMA);
}
