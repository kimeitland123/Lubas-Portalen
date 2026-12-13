# LuBaS 1.49.0: endringer

Grunnlag i EAR: ADR.OPS.C.007 med AMC1 (a), AMC1 (a)(1), AMC1 (b)(3), AMC1 og AMC2 (c) og GM1 (d).

## Kjøretøy og vedlikehold

- **Hvor:** SMS → Sikring → Kjøretøy. Alle profiler. Henvisningene til EASA vises bare på EASA-plasser.
- **Registreres per kjøretøy:** navn, type (brann og redning, eget, annen organisasjon på plassen), vedlikeholdsprogram, om punktene for daglig kontroll er fastsatt, og neste vedlikehold.
- **Vedlikeholdsregistreringer:** inn- og utdato, forebyggende eller korrigerende, hva som er kontrollert eller reparert, og hvem som utførte det (AMC1 (b)(3)). Registreringene kan ikke endres eller slettes. Serveren stopper det, også for ledelsen.
- **Ute av drift (ADR.OPS.C.007(d)):** fra-dato, feil, og bekreftelse på at kjøretøyet er merket og neste skift informert (GM1).
- Alle med skrivetilgang kan melde et kjøretøy ute av drift eller i drift, og registrere vedlikehold. Programmet endres av den som registrerte kjøretøyet, og av ledelsen.
- Et kjøretøy med registreringer kan ikke slettes. Det kan fases ut.
- **Oppgaver:** vedlikehold som forfaller innen 30 dager, kjøretøy ute av drift som ikke er merket, og på EASA-plass: brannbil ute av drift når det ikke er registrert redusert beredskapsnivå.

## Data

Nytt felt `vehicles` i SMS-dataene. Ingen migrering. Ingen data endres eller slettes.
