// Hulpjes voor het bladeren door de kaften en het overzicht per vak.
import { platenInVak } from './kast.js';

// Hoeveel platen in een vak herkend zijn, en hoeveel niet. Zonder vak: de hele collectie.
export function telling(platen, vakId = null) {
  const t = { herkend: 0, twijfel: 0, onbekend: 0, bezig: 0, totaal: 0 };
  for (const p of platen) {
    if (vakId !== null && p.vakId !== vakId) continue;
    t.totaal++;
    t[p.status in t ? p.status : 'onbekend']++;
  }
  return t;
}

// De kaften in een vak, op volgorde; desgewenst alleen wat nog niet herkend is.
// behoud: platen die tijdens het filteren herkend zijn en dus niet ineens mogen verdwijnen.
export function kaftenInVak(platen, vakId, alleenOpen = false, behoud = new Set()) {
  const lijst = platenInVak(platen, vakId);
  if (!alleenOpen) return lijst;
  return lijst.filter((p) => p.status === 'twijfel' || p.status === 'onbekend' || behoud.has(p.id));
}

// Een vaste kleur per plaat voor een kaft zonder afbeelding: zelfde artiest, zelfde tint.
export function kaftKleur(tekst) {
  let h = 0;
  for (const c of String(tekst ?? '')) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return `hsl(${h % 360} 45% 32%)`;
}
