# Backlog

## Open
- **LP-40** OpenAI alleen getest met een nagebootste API: controleren met een echte sleutel en de herkenning per model vergelijken (samen met LP-16).
- **LP-32** Sterren of notitie later in Discogs gewijzigd: de app neemt die niet over zolang hij er zelf al een heeft.
- **LP-24** Twee exemplaren van dezelfde plaat: bij opnieuw scannen kan de tweede nu als "verhuisd" worden gezien.
- **LP-18** Herkenning per strook testen met een echte API-sleutel op vak 1 en vak 2: hoeveel ruggen goed gelezen, per niveau (samen met LP-16).
- **LP-19** Gebogen ruggen (platen die in een waaier staan): randen in twee stukken zoeken (boven en onder) in plaats van één rechte schuine lijn.
- **LP-16** Herkenning per niveau vergelijken op dezelfde foto's (hoeveel ruggen goed, wat het kost), om het standaardniveau te kiezen.
- **LP-1** (zelf) Doorlopend scannen: tijdens het langs de kast bewegen automatisch elke ~2 s een foto, met de bestaande overlapdetectie. (Het live camerabeeld is met LP-12 vervallen; zou terug moeten als aparte modus.)
- **LP-2** De plek in de kast ook in een notitieveld van de Discogs-collectie zetten, als back-up van de locatie.
- **LP-3** Bestaande Discogs-collectie inlezen, zodat scans aan bestaande exemplaren worden gekoppeld.
- **LP-4** Een plaat op een gekozen plek tussenvoegen (nu: achteraan, daarna verschuiven).
- **LP-5** Oude foto's opruimen en opslaggebruik tonen.
- **LP-8** Artifact: foto's van ruggen bewaren (assets), zodat de uitsnede van de rug ook na herladen werkt.
- **LP-9** Artifact: collectie exporteren naar de gewone app (en naar Discogs) en andersom.
- **LP-6** Twee exemplaren van dezelfde release: tweede exemplaar ook in Discogs toevoegen.

## Gedaan (recent)
- **LP-38** (zelf) Nieuw logo (editie D8): woordmerk in de kop, beeldmerk als app-icoon (SVG, PNG 192/512, beginschermicoon 180, favicon) en nieuwe kleuren in het manifest. Het woordmerk wisselt mee met de donkere modus.
- **LP-41** (zelf) Een plaat die de app aan Discogs toevoegde, blijft daar staan zolang een andere plaat in de app hetzelfde exemplaar nog gebruikt (bijvoorbeeld bij een proefvak met dezelfde foto); de andere plaat neemt het over.
- **LP-39** (zelf) OpenAI-sleutel en vier OpenAI-modellen (GPT-6 Luna, 6.1 Terra, 6.2 Sol, 6.3 Astra) naast Claude voor de herkenning, via de Responses API met hetzelfde JSON-schema. Kosten per model bijgehouden uit de tokens die Claude en OpenAI terugmelden (Instellingen → Kosten), met de laatste tien verzoeken.
- **LP-20** (zelf) De app heet Groef (titel, kop, beginscherm, export). Database, cache en adres van de site blijven gelijk, zodat platen en koppelingen blijven werken.
- **LP-34** Spotify getest met het echte account: koppelen, album vinden en direct openen werken (na LP-37).
- **LP-37** (zelf) Spotify-zoeken gaf "403 Insufficient client scope": Spotify weigert sinds kort market=from_token. Nu een vast land (NL) en bij het koppelen de scope user-read-private; een oud token zonder die scope vraagt om opnieuw koppelen.
- **LP-36** (zelf) Spotify gaf 403 (sinds februari 2026 eist Spotify voor apps in ontwikkelmodus Premium bij de eigenaar en een gebruiker op de lijst). De app toont nu de uitleg van Spotify. Directe albumlink zonder de API: via het vergrootglas een gedeelde Spotify-link plakken; kom je terug van zoeken in Spotify, dan staat dat blad al open. Daarna gaat de groene knop direct naar het album.
- **LP-35** (zelf) Vergrootglas (ander album op Spotify) deed niets zichtbaar: het blad ging pas open na het zoeken, en een fout viel achter de plaatkaart. Nu gaat het blad meteen open, staat een fout erin, en is de knop groter.
- **LP-33** (zelf) Digitaal draaien: een groene knop bij elke plaat opent het album in Spotify (eenmalig koppelen, PKCE), en in de plaatkaart kan elk nummer apart. Niet op Spotify: Apple Music, de YouTube-video's van Discogs en zoeklinks; zelf een ander album kiezen kan ook. Telt mee bij de meest gedraaide, met onderscheid Plaat/Digitaal.
- **LP-30** (zelf) Sterren en een opmerking per plaat, ook naar Discogs. Bij het koppelen haalt de app je hele Discogs-collectie op: een plaat die er al in staat (ook een andere persing van hetzelfde album) gebruikt dat exemplaar met de bestaande sterren en notitie. Het plaatblad toont gegevens, nummers en het profiel van de artiest; de versies zitten achter een tik op de hoes. Sorteren op beoordeling.
- **LP-31** (zelf) Vak: bak dichter onder de foto, de hoes groter (opzij), en subtielere schaduw en vervaging rond de kaart eronder.
- **LP-29** (zelf) Opzij bladeren: lagere rij, de voorste hoes komt naar voren en is groter. In het plaatblad staat de foto van het vak over de hele hoogte van de platen, met de rug omlijnd (schuifbaar als de foto breder is dan het scherm).
- **LP-28** (zelf) Het vak past zonder scrollen: de fotostrook is lager op een kort scherm en de bak past zich aan. Bladeren door de bak omlaag of opzij, te kiezen met de knop naast de tellers (wordt onthouden); in de gekozen richting hoef je niet meer precies te slepen.
- **LP-27** (zelf) Op de website leek de collectie na verversen weg. Oorzaak: vlak na een update combineerde de browser de nieuwe pagina met een oude app.js uit zijn cache (GitHub Pages bewaart bestanden 10 minuten); de app crashte bij het starten en de kast leek leeg. De platen bleven bewaard. Nu vraagt de servicewerker altijd naar de nieuwste versie, en start de app toch niet, dan haalt de pagina eenmalig alles vers op en herlaadt.
- **LP-25** (zelf) Na herladen waren alle platen weg in de artifact. Oorzaak: de platen stonden onder een pad dat in de artifact-database een document is en geen lijst, dus elk opslaan mislukte. Nu een geldig pad, ook de kast in de database, een strenge nagebootste database in de tests, een knop "Niet bewaard" met nieuwe pogingen, een waarschuwing bij herladen zolang iets niet bewaard is, en op de website een verzoek om blijvende opslag.
- **LP-26** (zelf) Vakken met een eigen naam: toevoegen, hernoemen en verwijderen (platen mee naar een ander vak of ook weg). Het lege raster is weg; een oud raster houdt alleen de vakken met platen.
- **LP-22** (zelf) Plaat op een andere plek terugzetten, op drie manieren. *Opnieuw scannen*: "Hele vak opnieuw" herkent platen die binnen het vak of uit een ander vak verhuisd zijn, nieuwe platen, en markeert wat er niet meer staat als "niet gezien"; ook "Foto erbij" haalt platen uit een ander vak weg. *Verplaatsen*: via ⋯ een vak kiezen en in de bak "Ervoor" of "Erna" tikken. *Draaien*: de plaat gaat "uit de kast" (gestreept in de bak, teller op het tabblad); bij terugzetten kies je "Op zijn plek" of "Ergens anders".
- **LP-23** (zelf) Lijst met meest gedraaide platen onder Favorieten, met daarboven de platen die nu uit de kast zijn.
- **LP-21** (zelf) Plaat samenvoegen met de vorige of volgende (als een scheve rug als twee platen is gezien) of verwijderen, via de knop ⋯ bij de plaat. De best herkende blijft, met de rug over beide; je blijft op dezelfde plek in het vak.
- **LP-17** (zelf) Alle platen op de foto en "door een platenbak vliegen" in het Groef-ontwerp:
  - De app zoekt zelf de randen tussen de ruggen in de foto, ook schuin (78 i.p.v. 18 op vak 2). Elke rug gaat rechtgezet en genummerd naar het model, dat per strook leest; de plek op de foto komt uit de foto zelf. Stukken van dezelfde rug worden samengevoegd, twee ruggen in één strook gesplitst.
  - Vak: de foto als brede strook met de huidige rug schuin oplichtend en pijltjes erboven en eronder; slepen over de foto bladert mee. Daaronder een 3D-platenbak: slepen slaat de voorste hoes om en de volgende komt naar voren. Kaart met plek, titel, hartje, Hoes/Invullen en pijlen.
  - Uiterlijk zoals Groef: licht en warm, oranje accent, tabbalk Collectie / Platenkast / Scannen / Favorieten, knop "Discogs koppelen" en tandwiel bovenin.
  - Collectie als hoezenraster met Herkend/Onbekend en hartje, zoeken, filters, sorteren, raster of lijst; bij zoeken de kast met oplichtende treffers. Platenkast met vakkaarten (foto, statusstrook per rug). Scannen: eerst het vak, dan de foto. Favorieten.
- **LP-15** (zelf) Goedkoper herkennen: keuze Zuinig (Haiku), Gebalanceerd (Sonnet, standaard) of Beste (Opus) in Instellingen.
- **LP-14** (zelf) App online via GitHub Pages: https://bmerkus-web.github.io/LPcollector/ (met Discogs).
- **LP-13** (zelf) Nieuw uiterlijk: bovenbalk met naam en knop Instellingen (tabbalk weg), alles gecentreerd, getekende houten kast met labels per vak, grote tellers herkend/niet herkend, knoppen met tekst, licht en donker thema, Instellingen als kaarten met uitleg over Discogs in de artifact.
- **LP-12** (zelf) Eenvoudiger: kast als startscherm met per vak groen/oranje/rood en tellers; vak kiezen, foto kiezen, hele foto in één keer herkennen en meteen door de kaften bladeren (vegen, pijltjes, strook van het vak). Filter op niet herkend; hoes of zelf invullen vanaf de kaft; zoekresultaat opent het vak bij die kaft. Live camerabeeld vervallen.
- **LP-11** (zelf) Test met echte foto's van twee vakken: ingezoomde, scrollbare fotokaart, vergrootglas bij te veel smalle onleesbare ruggen, posities op halve hoogte, liggende platen negeren, bredere uitsnede van de rug.
- **LP-7** (zelf) Artifactversie om direct in Claude te testen: herkenning via Claude zelf (geen API-sleutel), collectie in de artifact-database, camera via de bestandskiezer. Geen Discogs (een artifact mag geen andere sites aanroepen).
- **LP-0** Eerste versie: ruggen scannen per vak, twijfel/onleesbaar markeren, hoes fotograferen, Discogs-zoeken en -toevoegen, kast met zoeken en plekaanduiding.
