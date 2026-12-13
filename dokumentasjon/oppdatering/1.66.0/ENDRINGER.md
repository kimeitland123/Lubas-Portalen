# LuBaS 1.66.0: endringer

Grunnlag i EAR: ADR.OPS.A.057 med AMC1 ADR.OPS.A.057(a)(1), AMC1 og GM1 ADR.OPS.A.057(a)(2);(3), og GM1 ADR.OPS.A.057(b).

## NOTAM-register

- **Hvor:** SMS → Sikring → NOTAM. Bare EASA-plasser. Alle som kan skrive, kan registrere.
- Hver NOTAM plassen sender til AIS, registreres med dato, emne etter listen i (b), tekst, varighet, periode og språk (d)(3).
- En NOTAM kan erstatte eller kansellere én tidligere NOTAM med samme emne (d)(5)–(d)(7). Den samme kan ikke erstattes to ganger.
- Ved bortfall av utstyr og tjenester kreves anslått slutt (c)(2).
- Når AIS har utstedt NOTAM-en, registreres nummer og dato, eller at den ikke ble utstedt (GM1 (b)).
- En registrert NOTAM kan ikke slettes. Serveren stopper det med 409, også for Safety Manager (f)(1).

## Oppgaver

- Nummer mangler to dager etter at NOTAM-en ble sendt (f)(1).
- Gå gjennom innholdet og informer personellet og organisasjonene etter utstedelse (e).
- Permanent informasjon inn i AIP innen tre måneder (c)(3). Langvarig midlertidig informasjon inn i AIP-supplement innen tre måneder (c)(4).
- Anslått slutt er passert: kanseller eller erstatt (c)(5).

## NOTAM-prosedyren

- **Hvor:** SMS → Sikring → Prosedyrer. Ny kontroll med 9 punkter etter AMC1 (a)(1), (d), opplæring etter AMC1 (a)(2);(3) og registre (f).

## Data

Ny liste `notams`. Ny nøkkel `a057` i `procChecks`. Ingen migrering. Ingen data endres eller slettes.
