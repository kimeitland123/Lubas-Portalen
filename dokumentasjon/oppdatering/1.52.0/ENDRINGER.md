# LuBaS 1.52.0: endringer

Grunnlag i EAR: ADR.OPS.B.026 med AMC1 og GM1.

## Kjøretøytillatelse

- **Hvor:** SMS → Sikring → Kjøretøy, i skjemaet for hvert kjøretøy. Alle profiler. Henvisningene til EASA vises bare på EASA-plasser.
- **Vilkår (a):** tillatelsen kan bare gis når kjøretøyet er merket og lyssatt (ADR.OPS.B.080), og har radio når det skal kjøres på manøvreringsområdet. Transponder krysses av når plassens SMGCS krever det.
- **Områder (c)(1):** hvor kjøretøyet kan kjøres. Påkrevd.
- **Gyldighet (c)(2):** tillatelsen gjelder ikke mens kjøretøyet er ute av drift.
- **Kallesignal (d):** påkrevd når kjøretøyet har radio. Et kallesignal som allerede er i bruk, stoppes. På manøvreringsområdet gir det oppgave om å samordne med lufttrafikktjenesten.
- **Suspensjon og tilbaketrekking (f)(1)(iii):** med grunn.
- Listen viser tillatelsen og kallesignalet for hvert kjøretøy, og hvor mange som har gyldig tillatelse (b).
- Tillatelsen gis av den som registrerte kjøretøyet, og av ledelsen.

## Data

Nytt felt `auth` på kjøretøy i `vehicles`. Ingen migrering. Ingen data endres eller slettes.
