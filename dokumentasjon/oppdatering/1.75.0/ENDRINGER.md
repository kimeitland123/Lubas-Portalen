# LuBaS 1.75.0: endringer

Grunnlag i EAR: ADR.OPS.B.075 med AMC1, GM1 og GM2 ADR.OPS.B.075(a)(1).

## Omgivelser

- **Hvor:** SMS → Sikring → Omgivelser. Bare EASA-plasser. Alle som kan skrive, kan registrere.
- Typer etter ADR.OPS.B.075(a) og AMC1 (d): hinder og turbulens, merking eller lys på hinder, farlige lys, blending, forstyrrelse av samband, navigasjon og overvåking, bakkelys, og annen aktivitet eller arealbruk.
- Det registreres om en hinderflate eller beskyttelsesflate gjennomtrenges, hvilken flate, når myndigheten ble varslet, og tiltaket (b).
- Oppgaver: varsle myndigheten når en flate gjennomtrenges, og beskrive tiltaket.
- En registrering lukkes når hinderet er fjernet eller risikoen er håndtert. Den kan ikke lukkes uten tiltak, eller uten varsling når en flate gjennomtrenges.
- En registrering kan ikke slettes. Serveren stopper det med 409.

## Vern av omgivelsene

- **Hvor:** SMS → Sikring → Prosedyrer. Ny kontroll med 5 punkter etter AMC1, GM1 og GM2.

## Data

Ny liste `safeguard`. Ny nøkkel `b075` i `procChecks`. Ingen migrering. Ingen data endres eller slettes.
