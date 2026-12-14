# LuBaS 1.104.0: endringer

Mål: LuBaS APP viser det som er lagret i portalen, uten at brukeren må lukke appen helt. Ingen data slettes, og databasen endres ikke.

## LuBaS APP henter nye data når den åpnes

- Appen sjekker for endringer når den åpnes, og når den kommer fram på skjermen igjen etter å ha ligget i bakgrunnen. Den sjekker ikke jevnlig mens den står åpen (Liam 14.12.2026).
- Knappen **Oppdater** (pilen øverst til høyre, ved siden av initialene) henter nye data med en gang. Appen sier fra med «Oppdatert.» eller «Alt er oppdatert.»
- Appen spør bare serveren om versjonsnummeret for plassens SMS. Hele registeret hentes bare når noe er endret. Det sparer data på mobilnett.
- Er et skjema, et ark eller et felt i bruk, venter appen til neste gang. Det du skriver, blir ikke borte.
- Kalenderen hentes på nytt når appen kommer fram på skjermen etter mer enn 5 minutter.
- Uten nett hopper appen over sjekken og prøver igjen neste gang den kommer fram.
- Tilgangen sjekkes på serveren hver gang, som før. Appen får bare data fra plassene brukeren har tilgang til.

## Forhåndsvisningen

- Forhåndsvisningen viser portalen og LuBaS APP side om side med de samme oppdiktede dataene. Endringer i appen vises i portalen, og omvendt.
