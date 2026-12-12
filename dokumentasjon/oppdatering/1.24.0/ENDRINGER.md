# LuBaS 1.24.0: endringer

Pakke 1 fra gjennomgangen av SMS-programmet (Liam 12.12.2026). Grunnlag: `lubas/vurdering-sms-programmet-1.23.0.md`, punkt A1, A2, A3 og A5.

## Krav på kontroller og møter (A2)

- Hver EASA-kontroll og hvert EASA-møte er merket **Krevd av regelverket** (IR), **AMC** eller **Veiledning** (GM), med henvisning. Merkingen er kontrollert mot EAR-filen (mars 2026). BSL-kontrollene er merket på samme måte.
- Kilden er `innhold/krav_regelverk.py`. `lag_innhold.py` stopper hvis en EASA-kontroll mangler merking.
- Listene over kontroller og møter viser det som er krevd av regelverket først.
- Det som er krevd av regelverket, og ikke er tatt i bruk, står under **Mangler i oppsettet** på oversikten. Det kan velges bort med begrunnelse. Begrunnelsen står i journalen.
- Lister som Master Admin har lagret før, får merkingen fra innholdet.

## Øverste leder (A3)

- Endringer godkjennes bare av landingsplassjef (militær), flyplassjef (BSL) eller ansvarlig leder (EASA og BSL), også som stedfortreder. Serveren setter hvem som godkjente og når.
- Saker med høy eller intolerabel restrisiko lukkes bare av den samme. Andre saker lukkes som før.
- Tekster, flyt og knapper bruker navnet på øverste leder for regelverket plassen har.

## Én revisjonsmodul (A1)

- Revisjoner og funn føres i SMS. Et funn kan kobles til et kravpunkt i samsvarsovervåkingen. Et avvik blir en sak med tiltak, med kravpunktet på saken.
- Samsvarsovervåking, fanen **Funn**, viser alle funn fra revisjonene, og saker koblet til et kravpunkt. Funn markeres som rapportert til ansvarlig leder eller landingsplassjef (ADR.OR.D.005(b)(11)).
- Fanen **Revisjoner** viser revisjonene i SMS.
- Kravregisteret viser antall åpne funn per krav. Revisjonsrapporten har et eget avsnitt for åpne funn.
- **Ingen data er borte.** Funn og revisjonsprogram som ble ført i samsvarsovervåkingen før 1.24.0, vises under «Ført her før 1.24.0». Et slikt funn kan gjøres om til en sak.
- Samsvarsovervåkingen henter SMS på nytt hver gang siden åpnes.

## Regelverk i tekstene (A5)

- Revisjonstypen heter **Tilsyn fra myndigheten** og gjelder både MLFM og Luftfartstilsynet. Gamle typer vises med det nye navnet.
- Rapporteringsplikten viser henvisningen for regelverket plassen har: forskriften § 16 (militær), ADR.OR.C.030 og (EU) 376/2014 (EASA), (EU) 376/2014 og BSL A 1-3 (BSL).
- Endringsmeldinger med gammel status vises som «Sendt til myndigheten».

## Rettet

- **Min oversikt** manglet i menyen for alle unntatt Master Admin.
- **Forslag** gikk ikke til Safety Manager.
- Lange navn i menyen ble kuttet. Nå brytes de over flere linjer.
- En oppgave uten ansvarlig viser «Ingen ansvarlig (velg ny)».

## Merknad

- Rollekombinasjon rk14 har status «Godkjent» i regnearket. Innholdet er laget på nytt, så den står som godkjent også i portalen.
- Er ingen øverste leder tildelt plassen, kan endringer ikke godkjennes og saker med høy restrisiko ikke lukkes før en er tildelt.

## Tester

- `test/tilgang.php`: Safety Manager kan ikke lukke en sak med høy restrisiko eller godkjenne en endring. Ansvarlig leder kan. Godkjenning kan ikke skrives inn uten å godkjenne.
- `test/nett.js`: funn fra SMS vises i samsvarsovervåkingen og markeres som rapportert.
- `test/fasit/profil-1.4.0.json` er laget på nytt. Eneste forskjell er merkingen av krav.
