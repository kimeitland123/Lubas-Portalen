# LuBaS 1.8.0 (testfase) – endringer

Dato: 11.12.2026. Forrige versjon: 1.7.0.

Grunnlag: Liams beslutninger 11.12.2026, punkt K5, K6, K7 og K19 (prosjektgrunnlaget avsnitt 2a), og D1 og D8 (avsnitt 2b).

## Konfidensielt i stedet for anonymt (D1)

- «Rapporter anonymt» heter nå «Rapporter konfidensielt».
- Teksten sier hvem som ser navnet: det lagres kryptert, og bare Safety Manager og stedfortreder kan se det. Alle andre, også Master Admin, ser «Konfidensiell rapportør».

## Navn på plassnivået (D8)

- «ATM-område» heter «Område» overalt. «ATM-mottak» heter «Mottak per område».
- Menyen på plassen viser plassens kode og navn i stedet for «SMS · Safety Management System».
- Startsiden for en ny plass heter som plassen, og knappen heter «Ta i bruk systemet».

## Årsaker og risikovurdering (K5)

- Hver sak får én eller flere årsaksgrupper før den sendes til evaluering: menneske, teknikk og utstyr, prosedyre, organisasjon, miljø og vær, eksterne aktører. Systemeier kvalitetssikrer listen.
- EASA-plasser kan i tillegg krysse av for de ni faktorene i GM1 ADR.OR.D.005(b)(3)(a)(1). Teksten er kontrollert mot EAR-filen.
- Årsaksgruppen står i saken og i regnearket med saker.
- Trinnene i risikovurderingen heter: Beskriv og finn farene, Vurder risikoen, Tiltak og beslutning, Aksept og iverksetting, Oppfølging og effekt.
- Gammel ORM-tekst vises som «risikovurdering», som før.

## Rapporter til Luftfartstilsynet (K6)

- Nye felt: kanal og kvittering. Kvitteringen kan føres etterpå.
- Serveren fører hvem som registrerte, og når.
- For hendelser: når dere ble kjent med den. Fristen på 72 timer regnes fra da (ADR.OR.C.030(d)(1)). En rapport sendt etter fristen merkes «Etter 72 timer».

## Ledelsens gjennomgang (K7)

- Nytt forum «Ledelsens gjennomgang» (LG) for alle regelverk, med henvisning per regelverk:
  - militær: forskriften § 7
  - EASA: ADR.OR.D.005(b)(7)
  - BSL: BSL E 4-1 § 5 (2) b og BSL A 1-1 pkt. 4.9
- Henvisningene er kontrollert mot EAR-filen og den ordrette teksten fra Lovdata.
- Plasser som hadde forumet LÅG, får det flyttet til LG, med møtene. Ingenting slettes. LPF var lokalt fra 1.4.0 og blir liggende.

## Opprydding og frister (K19)

- Det militære kravregisteret har den ordrette teksten fra forskriften for hvert punkt («Ordrett tekst» under kravet). Alle 24 punkter er kontrollert mot teksten.
- AATMP-01 og BSL A 1-3 er tatt ut av koden og innholdet. Vurderinger fra før blir liggende i dataene. Matrisen med tre nivåer fra før virker som før.
- Nye frister under Master-innstillinger → Saker: frister og eskalering:
  - tilbakemelding til den som meldte: 14 dager
  - vurdering av om et fullført tiltak virket: 90 dager (ADR.OR.D.005(b)(5))
- Begge fristene vises for Safety Manager under «Venter på deg». De gjelder saker fra 11.12.2026.
- Kopier oppsett: Safety Manager på to plasser kan kopiere oppsettet fra én plass til en annen som er under oppsett.
  - Med: avdelinger uten personer, lokale forum, kontroller og farer, hvilke kontroller som er i bruk, eskalering, indikatorer og områder.
  - Ikke med: akseptkriterier og personer.
- Sletting av en plass krever to ting:
  - at Safety Manager eller administratoren for operatøren har lastet ned alle data («Last ned alle data» på kortet)
  - at Master Admin har ført kundens bekreftelse
- Serveren fører hvem og når for begge og avviser sletting uten dem.

## Database

Ingen ny migrasjon.

## Tester

Nye tilgangstester for eksport og sletting. Alle tester er grønne, også nettleseren og WCAG-sjekken.
