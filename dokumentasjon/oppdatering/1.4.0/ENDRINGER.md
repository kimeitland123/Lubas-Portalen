# LuBaS 1.4.0 (testfase) – endringer

Dato: 11.12.2026. Forrige versjon på serveren: 1.0.0. Pakken har med alt fra 1.1.0 til 1.3.0. Last opp bare denne.

Grunnlag: Liams beslutning 11.12.2026 (svar 1–4) og de 23 punktene i regnearket, godkjent samme dag.

## Militær plass: bare forskriften

- Militær plass følger bare forskrift om militære landingsplasser (FOR-2025-11-25-2328).
- Tatt ut av produktet: innhold fra BR-, landingsplass- og plasstjenestebestemmelsen, ORM-prosedyren, AATMP-01, Sikkerhetsstyring i Luftforsvaret og BL 3911/3912. Notatene om at det militære kravet er strengere er fjernet.
- Generelt innhold:
  - Landingsplassjef og Safety Manager etter § 6.
  - Ferdighetssjekk med lokal gyldighet.
  - Ledelsens gjennomgang (§ 7) med generell agenda a–i og resultat j–n. Hyppigheten settes lokalt.
  - Rapporter: Årsrapport og Endringsrapport til myndigheten (§ 16).
  - Endringskategorier etter § 16.
  - Rettferdig kultur viser til (EU) 376/2014.
- Risikovurdering i fem trinn, uten ORM-nivå. ICAO-matrisen er standard. Safety Manager, landingsplassjef og LPOS kan sette plassens egen matrise.
- Feltlandingsplass er ikke med.

## Ingen data er slettet

- Roller, kontroller, fora, farer og kompetansekrav fra det gamle sentrale innholdet blir plassens egne. De er merket «Lokal · fra før 1.4.0».
- En annen matrise enn ICAO beholdes som plassens egen.
- Lister fra Master Admin som bygger på eldre innhold, erstattes av det nye innholdet. Det gamle står igjen i databasen.
- Tekst i årsrapporten fra den gamle malen vises under «Tekst fra tidligere mal».
- Vurderinger mot kravpunkter som ikke finnes lenger, vises under «Vurderinger fra tidligere register» (174 gamle punkter er kjent med navn).
- 5M og HFACS er tatt bort fra skjemaene. Feltene som er lagret, beholdes.

## Kravregistre

- Militært: 24 punkter fra forskriften (§ 15 er ikke med).
- BSL: 188 punkter, ordrett fra Lovdata 11.12.2026. Nye vilkår: E 3-2 og E 3-3, lufttrafikktjeneste, luftrutetrafikk og helikopterplass på bygning.
- EASA: 137 punkter som før. Lavsikt (ADR.OPS.B.045), natt (B.040), vinterbane (B.036) og forplasstjeneste (ADR.OR.B.070, F.015, F.020, F.050) vises bare når plassen har det.
- Rollekombinasjoner: reglene for LPOS er fjernet. Ny regel: Safety Manager på militær plass kan ikke ha driftsroller.
- Ansvarlig leder er egen rolle på BSL-plass, adskilt fra flyplassjefen (BSL E 4-1 § 4 (1) d, A 1-1 § 3 pkt. 3.1 b).

## Plassprofil med ICAO-begreper

- Felles for alle plasser: plasstype, kodetall og kodebokstav, flygeregler, dag eller natt, brann- og redningskategori, baner eller FATO med innflyging (ikke-instrument, ikke-presisjon, CAT I, II og III), D-verdi og FATO/TLOF.
- EASA: lavsiktsprosedyrer, vinterbane, forplasstjeneste og helikopterplass på flyplassen. CAT II og III gir lavsikt.
- Militær: knyttet til sivil flyplass (§ 8).
- BSL: utløpsdato for konsesjon og teknisk/operativ godkjenning, lufttrafikktjeneste, luftrutetrafikk og helikopterplass på bygning. Brann- og redningskategori regnes fortsatt ut fra flytypene.

## Frister og kalender

- Samsvarsovervåking og kalenderen viser fristene:
  - fornyet konsesjon 6 måneder før utløp (BSL E 1-1 § 14 (3));
  - fornyet godkjenning 6 måneder før for IFR, luftrutetrafikk, over 5700 kg eller 10 eller flere seter, ellers 3 måneder (BSL E 1-2 pkt. 4.2);
  - flyplassrapport innen 1. februar for stor flyplass (BSL E 4-1 § 4 (4) c).
- Kalenderen på plassen viser også planlagte revisjoner og dokumenter med revisjonsdato.
- **Min kalender** for den som har flere plasser: egne frister fra alle plassene. Serveren leser bare plasser brukeren har tilgang til. Master Admin har ingen kalender.

## Dokumentasjon

- Ny dokumenttype AIP (forskriften § 14, ADR.OPS.A.005). AIP uten revisjonsdato vises som mangel. Militært supplement har ingen egen støtte.
- Standing Orders Flying er ikke lenger en standardtype. Dokumenter som har typen, beholder den.

## Annet

- Mappen `innhold` er med i pakken. Den manglet i pakken for 1.3.0.
- Fasittesten er laget på nytt for 1.4.0.
- Testet på PHP 8.3 og 8.4: alle tester bestått.

## Avvik fra tidligere beslutninger

- Prosjektinstruksen sier at innhold fra Luftforsvarets bestemmelser er klarert og brukes. Det er erstattet av forskriften (Liam 11.12.2026). Planen og grunnlaget oppdateres av plantråden.
- Grunnlaget sa «Én plasstype per plass». Plasstype er nå en del av den felles plassprofilen for alle plasser.

## Ikke gjort ennå

- Inspeksjonsfrekvens og ROS-krav som følger av lufttrafikktjeneste, luftrutetrafikk og helikopterplass på bygning (E 4-2 § 6 (4), E 4-3 § 6 (3), E 1-1 § 11 (4)). Feltene finnes, og luftrutetrafikk brukes i fristen for fornyet godkjenning. Kravregisteret støtter vilkårene «ats», «rute» og «bygning» når de legges inn i regnearket.
- Kontroll-loggen slettes aldri automatisk, så kravet om oppbevaring i minst to år (E 4-2 og E 4-3) er oppfylt. Det er ingen egen visning av det.
