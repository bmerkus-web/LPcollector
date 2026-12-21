# Groef

Live: https://bmerkus-web.github.io/LPcollector/ (GitHub Pages, branch main).

Voorheen "LP Collector"; repository en adres van de site heten nog zo.

Web-app voor de telefoon om een platencollectie te catalogiseren:

1. **Scannen** – kies het vak en een foto van de ruggen (camera of fotorol). De app zoekt zelf de randen tussen de
   ruggen (ook als de platen scheef staan), zet elke rug recht en laat Claude per rug lezen. Zo wordt elke plaat
   op de foto een hoes, op de juiste plek. Overlappende foto's van hetzelfde vak geven geen dubbele platen.
   Staat er al iets in het vak, kies dan *Hele vak opnieuw* (verhuisde platen gaan mee, wat weg is wordt
   "niet gezien") of *Foto erbij* (het volgende stuk van het vak).
2. **Vak** – bovenaan de foto als brede strook, met de huidige rug oplichtend; sleep over de ruggen om te bladeren.
   Daaronder de platenbak: bladeren omlaag of opzij (knop naast de tellers) en de voorste hoes slaat om. Groen = herkend, geel = twijfel,
   grijs = onleesbaar. "Niet herkend" toont alleen die; fotografeer de hoes of vul zelf in.
3. **Platenkast** – je eigen vakken, elk met een naam, de foto en een statusstreepje per rug. *Vak toevoegen* (of
   *Nieuw vak* bij scannen); via ⋯ in een vak hernoem je het, maak je het leeg of verwijder je het (de platen
   gaan dan mee naar een ander vak, of worden ook verwijderd).
4. **Collectie** – alle hoezen, met zoeken, filters (herkend, decennium, genre), sorteren en raster of lijst.
   Bij zoeken licht de kast op waar de platen staan; een hoes opent het vak bij die plaat.
5. **Draaien en verplaatsen** – *Draaien* haalt een plaat "uit de kast"; *Terugzetten* zet hem op zijn plek
   of ergens anders. Via ⋯ kun je een plaat ook verplaatsen, samenvoegen met een buur of verwijderen.
6. **Favorieten** – tik op het hartje. Hier staan ook de platen die uit de kast zijn en de meest gedraaide.
7. **Discogs** – herkende platen gaan automatisch naar je Discogs-collectie (map "Uncategorized"). Staat de plaat
   er al in, ook als andere persing van hetzelfde album, dan gebruikt de app dat exemplaar met zijn sterren en
   notitie, en voegt niets dubbel toe.
8. **Plaat** – tik op Details voor sterren, een opmerking, de vakfoto, gegevens, nummers en iets over de artiest.
   Sterren en opmerking gaan ook naar Discogs. Tik op de hoes om een andere versie te kiezen.
9. **Digitaal draaien** – de groene knop opent het album in Spotify, het knopje bij een nummer alleen dat nummer.
   Staat het album niet op Spotify, dan wordt de knop grijs en toont hij Apple Music (als het daar staat), de
   YouTube-video's van Discogs en zoeklinks naar Spotify, YouTube Music, Deezer en Bandcamp. Met het vergrootglas
   kies je zelf een ander album op Spotify, of plak je een gedeelde
   albumlink (Delen → Link kopiëren); daarna gaat de knop direct naar dat album. Digitaal draaien telt mee bij de meest gedraaide platen (binnen een
   half uur niet dubbel), maar de plaat blijft in de kast; in Favorieten kies je Alles, Plaat of Digitaal.

## Instellen
- **Claude API-sleutel**: maak er een aan in de Claude Console (console.anthropic.com → API keys).
- **Herkenning**: Claude (Haiku, Sonnet of Opus) of een OpenAI-model, elk met de geschatte kosten per vak in dollars (uit de prijstabel, voor een gemiddeld vak). De werkelijke kosten staan onder Kosten.
- **OpenAI API-sleutel** (optioneel): platform.openai.com → API keys. Daarmee kun je bij Herkenning ook GPT-6 Luna, 6.1 Terra,
  6.2 Sol of 6.3 Astra kiezen. Onder *Kosten* staat per model wat de herkenning kostte, berekend uit de tokens die
  Claude en OpenAI terugmelden (prijzen van december 2026, in dollars).
- **Discogs-token**: discogs.com → Settings → Developers → *Generate new token*.
- **Spotify**: Instellingen → Spotify → *Koppelen*, eenmalig inloggen. De app gebruikt de Client ID van de eigen
  Spotify-app (developer.spotify.com, redirect `https://bmerkus-web.github.io/LPcollector/`, de eigenaar staat bij
  User Management). Geen geheim in de app (PKCE). Zonder koppeling, en in de artifact, opent de knop de zoekfunctie
  van Spotify.

Sleutels blijven op de telefoon (localStorage). Foto's gaan alleen naar de Claude API voor de herkenning;
de collectie zelf staat in IndexedDB op de telefoon (als artifact: in de privédatabase van de artifact), met
exporteren/importeren als back-up. Lukt opslaan niet, dan verschijnt *Niet bewaard*; de app probeert het
opnieuw en waarschuwt bij herladen.

## Ontwikkelen
```
npm start   # lokale server op http://localhost:8080
npm test    # tests
```
