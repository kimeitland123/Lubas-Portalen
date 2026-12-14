# LuBaS 1.107.0: endringer

Mål: det som ikke er sendt fra LuBaS APP, blir ikke liggende på en delt telefon etter utlogging. Fra vurderingen av LuBaS APP 1.97 (funn 5 og 8). Funn 1–4 kom i 1.99.0.

## Logg ut i appen

- **Hvor:** LuBaS APP → Mer → Logg ut.
- Har telefonen nett, sender appen først meldingene som venter.
- Er det fortsatt meldinger som ikke er sendt, eller har brukeren et utkast til «Meld fra», spør appen før den logger ut. Ved **Logg ut og slett fra telefonen** slettes brukerens meldinger og utkast fra telefonen, på alle plasser. **Avbryt** beholder alt, og brukeren er fortsatt logget inn.
- Har brukeren ingenting som venter, logger appen ut med en gang, som før.
- Utløper økten (brukeren blir logget ut av serveren), slettes ingenting. Meldingene sendes når brukeren logger inn igjen.
- Andre brukeres utkast og meldinger på samme telefon røres ikke.

## Gamle utkast

- Utkast eldre enn 14 dager ble skjult, men lå fortsatt på telefonen. Nå slettes de når appen åpnes.

## Skjermleser

- Hele appen var merket slik at en skjermleser leste opp alt ved hver endring. Nå leses bare beskjedene (for eksempel «Meldingen er sendt»).

## Tilgang

Ingen endring på serveren. Ingen data går på tvers av plasser eller kunder.

## Data

Ingen data på serveren endres eller slettes. Bare data på telefonen som brukeren selv velger å slette, eller utkast som er for gamle til å vises, fjernes. Ingen migrasjon.

## Tester

Fire nye nettlesertester for appen i `test/nett.js`. Nettlesertestene kjøres ikke på GitHub. En test av kjeden fra fare til lukket sak i portalen (`Kjeden: verifisert tiltak og restrisiko sender saken til lukking`) feiler også i main før denne endringen, og må ses på for seg.
