# LuBaS 1.63.0: endringer

Grunnlag i EAR: ADR.OPS.B.024 med AMC1 ADR.OPS.B.024(e).

## Kjøretillatelser

- **Hvor:** SMS → Organisasjon → Kompetanse, panelet «Kjøretillatelser». Bare EASA-plasser. Ledelsen registrerer.
- En tillatelse gis til en person med bruker på plassen, med områdene føreren kan kjøre på (c).
- Vilkårene (a)(1), (a)(2) og (a)(5) krysses av før tillatelsen gis.
- Opplæring (a)(3) og (c)(2)(i) hentes fra kompetansen for ferdsel på flyoperative flater. Språkferdighet (a)(4) og (c)(2)(ii) hentes fra kompetansen med språk når føreren kjører på manøvreringsområdet.
- Når et vilkår ikke lenger er oppfylt, får Safety Manager en oppgave om å følge opp eller suspendere.
- Tillatelsen kan suspenderes eller trekkes tilbake med begrunnelse (e)(1)(iii).
- Midlertidige tillatelser (d) registreres som før under Organisasjoner.

## Brudd på kjørereglene

- Brudd registreres i tillatelsen med dato, alvor, hva som skjedde, tiltak og eventuell sak (AMC1 (e)(d)).
- To eller flere brudd siste 12 måneder, der siste tiltak er «Ingen tiltak» eller «Advarsel», gir oppgave. Oppgaven forsvinner når et strengere tiltak er valgt, eller når det er krysset av for at de gjentatte bruddene er vurdert.
- Et registrert brudd kan ikke endres eller fjernes, og en tillatelse med brudd kan ikke slettes. Serveren stopper det med 409 (e)(2).
- Vanlige brukere kan ikke endre kjøretillatelser. Serveren ignorerer endringen.

## Data

Ny liste `drvAuth`. Ingen migrering. Ingen data endres eller slettes.
