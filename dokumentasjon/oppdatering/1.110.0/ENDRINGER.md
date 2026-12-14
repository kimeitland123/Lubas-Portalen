# LuBaS 1.110.0: endringer

Mål: utstyr med frist for kontroll, og regelen for bevisst overstyring når en kontroll gjøres med utstyr som ikke er i orden. Beslutning fra Liam 14.12.2026: utstyret er et nytt register og kommer som egen versjon etter 1.109.0.

## Nytt register: Utstyr

- **Hvor:** SMS → Kontroller → fanen **Utstyr**. Knappen **Registrer utstyr** åpner skjemaet.
- **Innhold:** navn, type, plassering, serienummer eller merking, ansvarlig, hyppighet i måneder, neste kontroll og status (I bruk eller Utfaset).
- **Hyppighet:** fra vedlikeholdsprogrammet. EASA-plasser: AMC1 ADR.OPS.C.005 (a)(1) og (2)(ii), fra EAR-filen. Er hyppigheten ikke fastsatt, står den som «Settes lokalt».
- **Kontroll av utstyret:** dato, resultat (Godkjent eller Avvik), utført av og merknad. Med hyppighet satt regnes neste kontroll ut fra datoen. Avvik krever merknad og setter utstyret ute av drift.
- **Ute av drift:** fra dato og feil. Utstyret vises som «Ute av drift» til det meldes i drift igjen.
- **Oppgaver:** forfalt kontroll, kontroll innen 30 dager og utstyr ute av drift gir en oppgave på **Min oversikt** til den ansvarlige. Uten ansvarlig går oppgaven til Safety Manager.
- **Kobling til kontroller:** i skjemaet for en kontroll velges utstyret som brukes. Skjemaet for utstyret viser hvilke kontroller som bruker det.

## Tilgang

Samme regler som for kjøretøy (1.49.0), sjekket på serveren:

- Alle som kan skrive, kan registrere kontroll av utstyret og melde det ute av drift eller i drift.
- Resten (navn, hyppighet, ansvarlig, utfasing) endres av den som registrerte utstyret, og ledelsen.
- Kontrollene av utstyret kan ikke endres eller slettes, heller ikke av Safety Manager.
- Utstyr med kontroller kan ikke slettes. Det fases ut i stedet.

## Bevisst overstyring: kontroll med utstyr som ikke er i orden (område 5)

- **Regel:** en kontroll registreres, og utstyret kontrollen bruker, er ute av drift eller forfalt for kontroll på datoen kontrollen er gjort. Utfaset utstyr telles ikke.
- **Hvor:** SMS → Kontroller → **Registrer**. LuBaS APP → kontroll → **Registrer**.
- **Henvisning:** AMC1 ADR.OPS.C.005 (EASA, fra EAR-filen). Forskriften § 9 (militær). Kravregisteret for BSL har ingen generell regel om kontroll av utstyr, så BSL-plasser viser «Regel i styringssystemet».
- Er prosedyren også ugyldig (område 8, 1.109.0), dekker én begrunnelse begge. Hver regel føres for seg på siden **Bevisste avvik**.
- Safety Manager kan gjøre regelen om til sperre for plassen, som de andre reglene.

## Data

Ingen data slettes. Ingen migrasjon. Nye felt i SMS-registeret: listen `equipment`, `equip` på kontroller og `ovIds` på gjennomføringer av kontroller.

## Tester

- `test/overstyring.php`: nytt avsnitt for utstyr (funn, stopp uten begrunnelse, registrering med begrunnelse, ute av drift, utfaset, prosedyre og utstyr sammen, henvisning).
- `test/tilgang.php`: nytt avsnitt for tilgang til utstyret, låste kontroller og sletting.

## Også med i denne pakken

Pakken har alt fra 1.107.0, 1.108.0 og 1.109.0. Detaljene står i `dokumentasjon/oppdatering/1.109.0/ENDRINGER.md`.
