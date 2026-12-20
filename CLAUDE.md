# Werkafspraken voor Claude (LP Collector)

## Communicatie
- Antwoord in het Nederlands, kort en zakelijk.
- In de app zelf zo min mogelijk uitleggende teksten en meldingen; liever beeld (kleuren, iconen) en geluid.
- **Doe bij elke opdracht om iets uit te voeren eerst een suggestie voor het model en de effort**, met een korte reden. Noem geen modelnamen in commits, PR's of code.

## Privacy
- Nooit het e-mailadres of andere persoonlijke gegevens van de eigenaar in externe verzoeken, commits of bestanden.
- API-sleutels en de Discogs-token staan alleen in de browser van de eigenaar (localStorage), nooit in de repository.
- Wensen van de eigenaar heten "zelf" in BACKLOG.md.

## Werkwijze
- Werk op een ontwikkelbranch. Nooit force-pushen of geschiedenis herschrijven.
- Vóór elke commit: `npm test`. Bij een bug eerst een test die het probleem laat zien, dan de fix.
- Na het afronden: commit, `origin/main` erin mergen, pushen, pull request maken en mergen, de artifact opnieuw bouwen (`node tools/build-artifact.mjs`, map `artifact/`) en bijwerken (artifact `acf436ee-449d-443e-95e9-047a4375cd0c`), en de live site controleren (https://bmerkus-web.github.io/LPcollector/, let op de hoofdletters).
- De artifactversie is dezelfde code met `LP_ARTIFACT` aan (`js/omgeving.js`): herkenning via de capaciteit `sample`, platen in `db`, geen Discogs, geen live camera.
- Houd BACKLOG.md bij: nieuwe wensen met een LP-nummer, afgeronde punten onder "Gedaan (recent)".

## Codestijl
- Commentaar in het Nederlands, op een **eigen regel** of aan het eind van een regel zonder code erachter. De test "geen code achter een commentaar" bewaakt dit.
- Geen frameworks of bundlers: statische site met ES-modules, zonder buildstap.
- Logica die te testen is (matching, kast, zoeken, scanverwerking) staat los van de interface (`js/app.js`).

## Opbouw
- `js/herkenning.js` – ruggen en hoezen lezen met de Claude API (SDK via esm.sh, pas geladen bij de eerste foto).
- `js/discogs.js` – zoeken en collectie bijwerken; één verzoekenrij met tussenpoos (60 per minuut).
- `js/match.js` – gelezen tekst vergelijken met Discogs-resultaten; overlap tussen opeenvolgende foto's.
- `js/scan.js` – van ruggen naar platen op hun plek in het vak.
- `js/kast.js`, `js/zoeken.js` – kastindeling, posities en zoeken.
- `js/db.js` – IndexedDB (platen en foto's) op de telefoon.
