# LP Collector

Live: https://bmerkus-web.github.io/LPcollector/ (GitHub Pages, branch main).

Web-app voor de telefoon om een platencollectie te catalogiseren:

1. **Vak** – tik in de kast op een vak en kies een foto van de ruggen (camera of fotorol). De hele foto wordt in één keer
   herkend; overlappende foto's van hetzelfde vak geven geen dubbele platen.
2. **Kaften** – daarna blader je meteen door de kaften van het vak (vegen, pijltjes of de strook van het vak).
   Groen = herkend, oranje = twijfel, rood = onleesbaar. Tik op het rode getal om alleen de niet herkende te zien;
   fotografeer daar de hoes of vul zelf in.
3. **Kast** – per vak een streepje per plaat in die kleuren, met het aantal herkend en niet herkend.
4. **Discogs** – herkende platen gaan automatisch naar je Discogs-collectie (map "Uncategorized").
5. **Zoeken** – zoek op artiest, titel, label, jaar, genre of decennium; de kast licht op waar de platen staan,
   en een treffer opent het vak bij die kaft, met een uitsnede van de rug.

## Instellen
- **Claude API-sleutel**: maak er een aan in de Claude Console (console.anthropic.com → API keys).
- **Herkenning**: Zuinig (Haiku, < €0,01 per vak), Gebalanceerd (Sonnet, standaard) of Beste (Opus, leest versleten ruggen het best).
- **Discogs-token**: discogs.com → Settings → Developers → *Generate new token*.
- **Kast**: aantal rijen en kolommen (vakken). Vakken heten A1, B1, … (kolom = letter, rij = nummer, van boven).

Sleutels blijven op de telefoon (localStorage). Foto's gaan alleen naar de Claude API voor de herkenning;
de collectie zelf staat in IndexedDB op de telefoon, met exporteren/importeren als back-up.

## Ontwikkelen
```
npm start   # lokale server op http://localhost:8080
npm test    # tests
```
