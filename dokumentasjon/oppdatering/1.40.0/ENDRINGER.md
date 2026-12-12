# LuBaS 1.40.0: endringer

Grunnlag i EAR: ADR.OR.D.035(c) og (d)(5) og (7), med AMC1 ADR.OR.D.035. Oppbevaringstiden er godkjent av systemeier 12.12.2026.

## Kompetansehistorikk

- **Problem før:** når en kompetanse ble fornyet, ble den gamle registreringen skrevet over. Når dato tatt ble tømt, forsvant registreringen. Opplæring og kjøretillatelser skal kunne dokumenteres i minst fire år etter at arbeidsforholdet sluttet.
- **Nå:** serveren tar vare på en registrering som endres eller fjernes. Den lagres med tidspunkt og hvem som endret.
- Gjelder også registreringer for personer uten bruker i portalen. En registrering som flyttes til en ny bruker, regnes ikke som fjernet.
- Historikken kan ikke endres eller slettes, heller ikke av Safety Manager. Serveren avviser forsøket.
- **Hvor:** i kompetanseskjemaet for personen, under «Tidligere registreringer» på hvert krav.
- Historikken er med i eksporten fra plassen.

## Personvern

`dokumentasjon/PERSONVERN.md` har nå tabellen over oppbevaringstid som systemeier godkjente 12.12.2026.

## Data

Nytt felt `compsHist` i SMS-dataene. Det fylles fra og med denne versjonen. Ingen migrering. Ingen data endres eller slettes.
