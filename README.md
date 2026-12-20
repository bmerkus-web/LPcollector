# LP Collector

Web-app voor de telefoon om een platencollectie te catalogiseren:

1. **Scannen** – kies het vak in de kast en fotografeer de ruggen van links naar rechts. Elke rug krijgt een kleur:
   groen = herkend, oranje = twijfel, rood = onleesbaar. Overlappende foto's geven geen dubbele platen.
2. **Hoes** – tik op een oranje of rode rug en fotografeer de voorkant; de app zoekt de plaat opnieuw op.
3. **Discogs** – herkende platen gaan automatisch naar je Discogs-collectie (map "Uncategorized").
4. **Zoeken** – zoek op artiest, titel, label, jaar, genre of decennium; de kast licht op waar de platen staan,
   met vak, plek in het vak en een uitsnede van de rug.

## Instellen
- **Claude API-sleutel**: maak er een aan in de Claude Console (console.anthropic.com → API keys).
- **Discogs-token**: discogs.com → Settings → Developers → *Generate new token*.
- **Kast**: aantal rijen en kolommen (vakken). Vakken heten A1, B1, … (kolom = letter, rij = nummer, van boven).

Sleutels blijven op de telefoon (localStorage). Foto's gaan alleen naar de Claude API voor de herkenning;
de collectie zelf staat in IndexedDB op de telefoon, met exporteren/importeren als back-up.

## Ontwikkelen
```
npm start   # lokale server op http://localhost:8080
npm test    # tests
```
De camera werkt alleen via https (of localhost).
