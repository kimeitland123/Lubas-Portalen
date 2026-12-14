# LuBaS 1.109.0: endringer

Mål: tredje og siste del av bevisst overstyring etter planen (område 5, 7 og 8). Beslutning fra Liam 14.12.2026: LuBaS sier fra når noen gjør noe de ikke kan eller bør. Den som går videre likevel, skriver en begrunnelse. Det må stå noe, men det er ingen minste lengde.

Mekanismen er den samme som i 1.105.0 og 1.108.0. Regelen sjekkes på serveren. Uten begrunnelse lagres ingenting. Overstyringen logges, Safety Manager får en oppgave med frist på 7 dager, og den står på siden **Bevisste avvik**. Safety Manager kan gjøre hver ny regel om til sperre for plassen.

## Område 5: status for landingsplassen

- **Regel:** landingsplassen settes i drift igjen (fra restriksjoner eller stengt) mens en påkrevd kontroll er forfalt eller ikke registrert, eller et avvik fra en kontroll er åpent.
- **Hvor:** SMS → **Endre status** → I drift. Arbeid → **Arbeidet er ferdig** → Klar til bruk, når arbeidet stengte plassen. LuBaS APP → status for plassen.
- **Henvisning:** ADR.OPS.B.015 (EASA, fra EAR-filen). BSL E 4-1 § 4 (5) og § 6 (10) (BSL, fra kravregisteret). Forskriften § 17 (militær).
- Statuslinjen viser «Åpnet med overstyring» så lenge plassen er i drift etter en slik åpning.
- Utstyr med frist for kontroll er ikke med i denne versjonen. Det er et nytt register og bygges for seg.

## Område 7: rapportering til myndigheten

- **Regel:** en sak med rapportplikt (fra mottaket) lukkes før den er registrert som rapportert til myndigheten.
- **Hvor:** SMS → sak → **Lukk saken**, eller status satt til **Lukket**. Dialogen viser dette sammen med det andre som mangler (område 4). Én begrunnelse dekker begge, men hver regel føres for seg.
- **Henvisning:** ADR.OR.C.030 (EASA). (EU) 376/2014 (BSL). Forskriften § 16 (militær).
- Varselet om fristen på 72 timer i mottaket står som før.

## Område 8: dokumenter

- **Regel:** en kontroll registreres, og prosedyren kontrollen er innført av, er utløpt for revisjon, har ingen godkjent versjon, eller er trukket tilbake.
- **Hvor:** SMS → Kontroller → **Registrer**. LuBaS APP → kontroll → **Registrer**.
- **Henvisning:** ADR.OR.E.005(g)(1) (EASA, fra EAR-filen).
- «Sist utført før LuBaS» er ikke en ny gjennomføring og sjekkes ikke. Plass uten dokumentasjon sjekkes ikke.

## LuBaS APP

Svarer serveren at en handling krever begrunnelse, viser appen det som mangler, med **Avbryt** og **Fortsett likevel**. Gjelder status for plassen og registrering av kontroller.

## Tilgang

All sjekk skjer på serveren. Stemplene settes av serveren. Et stempel fra før kan ikke brukes som ny begrunnelse. Ingen data går på tvers av plasser eller kunder.

## Data

Ingen data slettes. Ingen migrasjon. Nye felt i SMS-registeret: `ov` på statusen for plassen og på gjennomføringer av kontroller, og `ovIds` på lukkede saker.

## Tester

- `test/overstyring.php`: nye avsnitt for status, lukking med rapportplikt og kontroll etter ugyldig prosedyre.

## Også med i denne pakken

Pakken har alt fra 1.107.0 og 1.108.0. Detaljene står i `dokumentasjon/oppdatering/1.108.0/ENDRINGER.md`.
