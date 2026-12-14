# LuBaS 1.108.0: endringer

Mål: bevisst overstyring for risiko, saker og endringer (område 3, 4 og 6 i planen). Beslutning fra Liam 14.12.2026: LuBaS sier fra når noen gjør noe de ikke kan eller bør. Den som går videre likevel, skriver en begrunnelse. Det må stå noe, men det er ingen minste lengde.

Mekanismen er den samme som i 1.105.0. Regelen sjekkes på serveren. Uten begrunnelse lagres ingenting. Overstyringen logges, Safety Manager får en oppgave med frist på 7 dager, og den står på siden **Bevisste avvik**. Safety Manager kan gjøre hver ny regel om til sperre for plassen.

## Område 3: risiko

- **Regel:** et tiltak i en risikovurdering settes som **Verifisert**, men det er ikke registrert som implementert, eller risikovurderingen har ingen plan for å kontrollere effekten (trinn 5).
- **Hvor:** Risiko → åpne en risikovurdering → status for tiltaket, eller **Rediger fare**.
- **Henvisning:** ADR.OR.D.005(b)(5) (EASA, fra EAR-filen). FOR-2003-08-21-1068 § 5 (2) d (BSL, fra kravregisteret).
- En ny risikovurdering, for eksempel en kopi, sjekkes ikke. Bare overgangen til Verifisert i en risikovurdering som finnes fra før.
- Å starte en endring før risikovurderingen er akseptert, dekkes av regelen i område 6.

## Område 4: saker

- **Regel 1:** en sak lukkes uten årsak (kort årsak og årsaksgruppe), med tiltak som ikke er verifisert, eller uten at effekten av tiltakene er vurdert.
- **Hvor:** SMS → sak → **Lukk saken**, eller status satt til **Lukket**.
- **Henvisning:** ADR.OR.D.005(b)(5) (EASA). FOR-2003-08-21-1068 § 5 (2) d (BSL).
- Før var tiltak som ikke var verifisert en sperre i nettleseren. Nå er det en regel med begrunnelse, sjekket på serveren.
- **Sperrer som står:** sak fra myndigheten lukkes ikke før lukkedatoen fra myndigheten er registrert. Det sjekkes nå også på serveren. Sak med betydelig sikkerhetsmessig betydning lukkes ikke før granskningen er registrert (som før).
- Forbedringsforslag har egen flyt og er ikke med.
- **Regel 2:** fristen for et tiltak i en sak flyttes for tredje gang eller mer.
- **Hvor:** Min oversikt → **Flytt frist**, i portalen og i LuBaS APP. Skjemaet sier fra før du flytter. Begrunnelsen for å flytte fristen er også begrunnelsen for overstyringen.
- Serveren teller hvor mange ganger fristen er flyttet. For eldre tiltak telles flyttingene i historikken.

## Område 6: endringer

- **Regel:** en endring registreres som innført (i drift) før risikovurderingen er akseptert, før valgte tiltak i risikovurderingen er implementert, før dokumentene er revidert, eller før arbeidet er ferdig. Endring uten koblet risikovurdering gir også regelen.
- **Hvor:** SMS → Endringer → åpne endringen → **Registrer at endringen er innført**. Skjemaet viser det som mangler og ber om begrunnelse. Knappen heter da **Registrer likevel**.
- **Henvisning:** ADR.OR.D.005(b)(6)(ii) (EASA, fra EAR-filen).
- **Sperre som står:** endring som krever forhåndsgodkjenning fra myndigheten, innføres ikke før godkjenningen er mottatt (ADR.OR.B.040 (c)). Den sperren er i flyten for endringer, som før.

## Militære plasser

Forskriften (FOR-2025-11-25-2328) har ikke egne krav til disse stegene. Henvisningen står derfor som «Regel i styringssystemet». Ingenting hentes fra annet militært regelverk.

## Tilgang

All sjekk skjer på serveren. Stemplene (hvem, når, begrunnelse, hva som manglet) settes av serveren. Det nettleseren sender, gjelder ikke. Et stempel fra før kan ikke brukes som ny begrunnelse. Ingen data går på tvers av plasser eller kunder.

## Data

Ingen data slettes. Ingen migrasjon. Nye felt i SMS-registeret: `closeOv` på saker, `dueN` og `dueOv` på tiltak i saker, `ov` og `ovId` på tiltak i risikovurderinger, og `driftOv` på endringer.

## Tester

- `test/overstyring.php`: nye avsnitt for lukking, frist, tiltak i risikovurdering og endring i drift. Uten begrunnelse stoppes handlingen, og ingenting lagres. Med begrunnelse lagres handling, overstyring og oppgave. Sperre, henvisning og at stempel fra før ikke gjelder, er også testet.

## Også med i denne pakken

Pakken har alt fra 1.107.0 (utlogging i LuBaS APP sletter det som ikke er sendt, etter spørsmål). Detaljene står i `dokumentasjon/oppdatering/1.107.0/ENDRINGER.md`.
