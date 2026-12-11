# LuBaS 1.2.1 (testfase) – endringer

Dato: 11.12.2026. Forrige versjon på serveren: 1.0.0. Pakken har med alt fra 1.1.0 til 1.2.0.

## Nytt i 1.2.1

- Sidemenyen i SMS er delt i Daglig og Styring, som menyen inne i SMS.

## Fra 1.2.0 Last opp bare denne.

## Oppstart og veiledning

- Oppstartsveiviser for nye landingsplasser (grunnlaget 3b). Alle kontroller og møteforum starter som «Ikke aktivert» og gir ingen frister eller avvik. Safety Manager tar hvert punkt i bruk fra en startdato, eller velger det bort med begrunnelse. Fristen regnes fra startdatoen. Påkrevde punkter kan ikke velges bort. Påminnelse etter 30 dager, som kan endres. Valgene står i journalen.
- Ny veiledning: «Sett opp systemet klart til bruk», ti steg med ansvar, rekkefølge og roller per plasstype.
- Oppstartslisten på landingsplasskortet følger plasstypen.

## EASA-sertifisert plass

- «Risikovurdering» i stedet for ORM i alle sider, vinduer og utskrifter på plass med bare EASA.
- Endringer følger ADR.OR.B.040. Endringen merkes som «krever forhåndsgodkjenning» (a og b), «meldes etter avtalt prosedyre» (d) eller intern. Berørte parter og samsvar med regelverket skrives inn før godkjenning (f). En endring som krever forhåndsgodkjenning, kan ikke innføres før godkjenningen fra Luftfartstilsynet er registrert (c).
- Arbeid på bevegelsesområdet følger ADR.OPS.B.070: arbeidet kan ikke startes før sikkerhetsvurderingen og arbeidstillatelsen er registrert (AMC1 ADR.OPS.B.070(c)(2) og (c)(3)).
- Accountable manager kan godkjenne endringer og endre status for plassen.

## Min oversikt og menyen

- «Gjør nå» samler saker i ditt steg og oppgavene dine i én liste. Hovedknappen heter «Meld fra».
- Vær: METAR og TAF fra Meteorologisk institutt (api.met.no). Hentes av serveren og mellomlagres i 10 minutter. Tid i UTC.
- Menyen i SMS er delt i Daglig og Styring.
- Safety Manager kan slå av Vær, Arbeid, Sikkerhetsmeldinger og Kalender. Data slettes ikke.

## Logo

- Master Admin kan bytte logoen under Sikkerhetskopi og lagring: PNG, høyst 500 kB og 2000 × 2000 piksler. SVG avvises. Bildet lagres på nytt på serveren. «Gå tilbake til LuBaS-logoen» gjenoppretter standarden. Byttet logges.
- Logoen står på innloggingen, i menyen, som fanikon, i veiledningene og på utskrifter.

## Personvern og innsyn

- Master Admin ser tall fra 1 til 4 som «under 5».
- Navnet i en anonym melding er kryptert i databasen.
- Alle kan laste ned sine egne data (lenken «Last ned mine data» nederst i menyen).
- Safety Manager får e-post når det kommer en ny sak. E-posten har ikke innhold eller navn.
- Om-siden viser de faste reglene.

## Data

- Saker, kontroller, arbeid, endringer og journal har egne rader i tabellen `sms_poster`. Registeret som JSON leses fortsatt, så forrige versjon virker med databasen.
- Testdataene fra testfasen kan slettes én gang av Master Admin, med sikkerhetskopi først.
- Retting: første innførsel i journalen på en ny plass ble ikke lagret.
- Databaseversjon etter oppdateringen: 4. Migrasjon 3 lager `sms_poster` og merker at testdata kan slettes. Migrasjon 4 lager `ekstern_cache`. Ingenting slettes.

## Fra 1.1.4

- Plass med bare EASA får ikke militært innhold. Statusen heter I drift, I drift med restriksjoner eller Stengt. Fanene under Rapporter brytes over flere linjer.

## Fra 1.1.0 til 1.1.3

- Nytt navn og logo, oppdatering uten tap av data, Master Admin uten innsyn, ingen MLFM-funksjoner, ingen merking om KI og ingen påminnelser om gradering, «myndigheten» i endringsflyten, menyen på smal skjerm.

## Ikke med ennå

- Engelsk språk.
- NOTAM, AIP og ECCAIRS. Krever avtale og tilgang.
- Regelverk for helikopterplasser og små flyplasser (fase 8). Krever BSL-tekstene som kilde.
- Inntrengingstest av noen utenfor prosjektet, og test med to til tre brukere per rolle.

## Testet

- Alle tester grønne på PHP 8.3 og PHP 8.4 med MariaDB: fletting, tilgang mot PHP-laget, nettleseren, første oppsett og oppdatering uten tap av data. ROS-analysen ligger i `dokumentasjon/ROS.md`.
