# Vingerafdruk Oefenen

Oefen met vingerafdrukken: herken het patroon, zet de minutiae en vergelijk een spoor met een referentieafdruk. Elk antwoord wordt meteen nagekeken.

*English: practise reading fingerprints: name the pattern, mark the minutiae and compare a mark with a reference print, with an answer key for every exercise. Use the English button at the top right.*

![Een oefening met minutiae, nagekeken](docs/minutiae.jpg)

**Alle vingerafdrukken zijn door het programma gemaakt. Er zitten geen afdrukken van echte mensen in.**

## Gebruiken

1. Download `Fingerprint-Practice.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser.
3. Kies bovenaan *Patroon*, *Minutiae* of *Vergelijken*.

Installeren is niet nodig.

## Wat het kan

- **Patroon:** boog, tentboog, lus naar links of rechts, kring en dubbele lus. Bij een lus ook ulnair of radiaal, en het aantal lijnen tussen kern en delta.
- **Minutiae:** zet eindigende lijnen en splitsingen in een kader. Je ziet wat goed is, wat je miste en waar je een ander type koos.
- **Vergelijken:** koppel punten in een spoor aan een referentieafdruk en trek een conclusie. In ongeveer de helft van de oefeningen komt het spoor van een andere vinger met hetzelfde patroon en de kern en delta op bijna dezelfde plek.
- **Drie niveaus:** van een duidelijke afdruk tot een klein spoor met achtergrond, vervorming en plooien.
- **Ronde op tijd:** 10 patronen, 3 oefeningen met minutiae of 4 vergelijkingen achter elkaar. De klok loopt alleen zolang een oefening open staat.
- **Voortgang:** per soort oefening en niveau zie je van elke ronde hoeveel je goed had en hoe lang je er gemiddeld over deed.
- **Codes:** een code zoals `M2-4821` geeft altijd dezelfde oefening, zodat je die kunt delen.

![Een spoor en een referentieafdruk vergelijken](docs/vergelijken.jpg)

![De voortgang over twaalf verzonnen rondes](docs/voortgang.jpg)

## Hoe de afdrukken ontstaan

De plek van kern en delta bepaalt de richting van de lijnen, volgens het model van Sherlock en Monro (1993). Herhaald filteren in die richting laat de lijnen groeien, zoals bij SFinGe van Cappelli, Maio en Maltoni. Het programma leest de minutiae uit de schone afdruk en voegt daarna pas druk, slijtage, vervorming en achtergrond toe. Daardoor staat het antwoord vast, ook als het spoor slecht is.

## Waar je op moet letten

- Dit is oefenmateriaal, geen opleiding tot dactyloscoop. Gebruik het niet voor zaken.
- De patronen komen even vaak voor. Bij echte vingers is dat niet zo.
- De kring met centrale zak en samengestelde patronen zitten er niet in.
- Punten die in de afdruk onduidelijk zijn, tellen niet mee. Een minutia telt als gevonden binnen 0,46 mm.
- In een ronde op tijd is de score bij minutiae: goed gezette punten, gedeeld door alle minutiae plus de onterechte punten. Bij een lus vraagt de ronde alleen het patroon.
- Je voortgang staat alleen in de browser waarin je oefent. Wis je de browsergegevens, dan is die weg.
- De grens van 8 bruikbare punten bij *Vergelijken* is een eigen keuze. De [vakbijlage van de politie](https://politie.nl/binaries/content/assets/politie/onderwerpen/cold-cases/dact-fol-hl-vakbijlage-dactyloscopisch-onderzoek-sporen-juli-2024.pdf) noemt geen vast aantal.
- Getest in Chromium, op computerformaat en telefoonformaat. Niet getest in Firefox en Safari, en niet beoordeeld door een dactyloscoop.

## Internet en updates

Alles gebeurt op je eigen apparaat; ook je resultaten blijven daar. Het programma kijkt hoogstens één keer per dag bij GitHub of er een nieuwe versie is; uitzetten kan bij *Uitleg*. Met *Bijwerken* vervangt het zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand.

## Bronnen

- [Politie: vakbijlage Dactyloscopisch onderzoek sporen](https://politie.nl/binaries/content/assets/politie/onderwerpen/cold-cases/dact-fol-hl-vakbijlage-dactyloscopisch-onderzoek-sporen-juli-2024.pdf), voor de werkwijze, conclusies en termen
- [NIST: Pattern Classification](https://tsapps.nist.gov/trainingtool/FundamentalAFISSearching/PatternClassification.html) en [Glossary](https://tsapps.nist.gov/trainingtool/ResourcesTab/Glossary.html), voor de patronen, kern, delta en minutiae

## Voor ontwikkelaars

JavaScript in één HTML-bestand, omdat je er dan zonder installatie mee kunt oefenen, ook op een telefoon. Er zijn geen dependencies. `print.js` maakt de afdrukken en leest de minutiae, `exercise.js` maakt en scoort de oefeningen, `round.js` regelt de rondes op tijd, `progress.js` tekent de voortgang, `viewer.js` toont een afdruk en `app.js` de rest van het scherm. De bestanden die met `kit` beginnen komen uit [tool-starter](https://github.com/svgbml/tool-starter).

```
node --test       # tests
node build.js     # maakt dist/Fingerprint-Practice.html
node look.js      # maakt de oefeningen in een browser en bewaart schermafbeeldingen (heeft Playwright nodig)
```

Een wijziging in `print.js` of `exercise.js` kan bestaande codes een andere oefening geven.

Nieuwe versie uitbrengen: verhoog `version` in `tool.js` en start bij *Actions* de workflow *Release*. Die maakt de release en zet het programma op de branch `program`, waar de updater kijkt. De updater werkt alleen als de repository openbaar is.
