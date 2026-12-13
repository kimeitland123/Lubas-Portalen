# LuBaS 1.54.0: endringer

Grunnlag i EAR: ADR.OPS.A.060, ADR.OPS.A.065 med AMC1 og AMC2 ADR.OPS.A.065(a).

## Rapporter om baneforhold

- **Hvor:** SMS → Sikring → Baneforhold. Bare EASA-plasser.
- **Hva:** en logg over rapporter om baneforhold (RCR) slik de er vurdert og sendt. Feltene følger rekkefølgen i AMC2 ADR.OPS.A.065(a): tidspunkt, laveste banenummer, og for hver tredjedel RWYCC, dekning, dybde og beskrivelse. Bredde når den er mindre enn kunngjort, og merknader for situasjonsbevissthet.
- **Beskrivelser:** bare de 19 begrepene i ADR.OPS.A.065(a).
- **LuBaS regner ikke ut RWYCC.** Friksjonsmålinger kan ikke føres (A.065(d)).
- **Sendt:** til lufttrafikktjenesten alltid. Til AIS når banen er forurenset (ADR.OPS.A.060, AMC1). NOTAM når banen er SLIPPERY WET (A.065(e)).
- **Oppgave:** viser siste rapport forurensning og er eldre enn ett døgn, minner LuBaS om ny rapport og en avsluttende rapport med WET eller DRY (A.065(c)).
- En registrert rapport kan ikke endres eller slettes. Serveren stopper det.
- Alle med skrivetilgang registrerer.

## Data

Nytt felt `rcr` i SMS-dataene. Ingen migrering. Ingen data endres eller slettes.
