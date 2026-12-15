# ROS-analyse for LuBaS-portalen 1.4.0

Risiko- og sårbarhetsanalyse for nettversjonen på eitlandgruppen.no/intern. Dato: 11.12.2026. Gjennomgås før pilot og ved hver større endring. Systemeier kvalitetssikrer.

Sannsynlighet (S) og konsekvens (K) er satt fra 1 (lav) til 3 (høy). Risiko = S × K.

| # | Uønsket hendelse | S | K | Risiko | Tiltak i portalen | Gjenstår |
|---|---|---|---|---|---|---|
| 1 | Uvedkommende logger inn med stjålet passord | 2 | 3 | 6 | Tofaktor (TOTP) for alle. Kontoen låses etter fem feil. En brukt kode godtas ikke på nytt. Ingen egenregistrering | Opplæring i å ta vare på telefonen med tofaktorappen |
| 2 | En bruker ser data fra en annen landingsplass | 1 | 3 | 3 | Tilgangen avgjøres i PHP på serveren for hvert kall. 178 tilgangstester kjøres ved hver endring, også for Min kalender | Inntrengingstest av noen utenfor prosjektet |
| 3 | Driftsadministrator eller Eitland Gruppen ser innholdet i meldingene | 1 | 3 | 3 | Serveren gir ikke Driftsadministrator SMS, dokumenter eller filer. Oversikten viser bare status og antall, og tall fra 1 til 4 vises som «under 5» | – |
| 4 | Navnet i en anonym melding lekker ved innbrudd i databasen | 1 | 3 | 3 | Navnet er kryptert i databasen. Nøkkelen ligger i datamappen utenfor nettstedet | Nøkkelen (mappen `nokler`) må tas vare på sammen med sikkerhetskopiene. Uten den kan navnene ikke leses |
| 5 | Skript i en opplastet logo | 1 | 2 | 2 | Bare PNG. Serveren sjekker filtype og innhold, og lagrer bildet på nytt med GD. SVG avvises. CSP stopper skript som ikke er bygget inn | – |
| 6 | Data går tapt ved oppdatering | 1 | 3 | 3 | Full sikkerhetskopi før hver migrasjon. Feiler kopien, endres ingenting. Migrasjonene legger bare til. Forrige versjon virker med den nye databasen | Øv veien tilbake i testmiljøet før hver versjon |
| 7 | Testdataene slettes ved en feil etter at ekte data er lagt inn | 1 | 3 | 3 | Sletting av testdata kan bare gjøres én gang, krever at Driftsadministrator skriver SLETT TESTDATA, og serveren tar kopi først. «Behold dataene» fjerner valget | Slett testdataene før ekte data legges inn |
| 8 | Journal eller logg endres i ettertid | 1 | 2 | 2 | Journalen er sperret med utløsere i databasen og i PHP. Loggen kan ikke endres fra portalen | – |
| 9 | Været (METAR og TAF) er gammelt eller mangler | 2 | 2 | 4 | Tidspunktet for henting vises. Er tjenesten nede, vises siste svar med tidspunkt. Teksten sier at LuBaS aldri gir klarering, og at fartøysjefen avgjør | Avtale med Meteorologisk institutt om varig tilgang. Tafmetar-tjenesten skal ifølge met.no erstattes av IWXXM og SWIM |
| 10 | E-postvarsel avslører innhold | 1 | 2 | 2 | E-posten sier bare at en ny sak venter, uten innhold og uten navn | – |
| 11 | E-postvarsel kommer ikke fram | 2 | 1 | 2 | Alt som venter, står også under «Gjør nå» på Min oversikt. Hvert forsøk logges | Sjekk at Domeneshop sender e-post fra domenet (SPF) |
| 12 | Webhotellet er nede | 2 | 2 | 4 | Daglig sikkerhetskopi på serveren | Kopi utenfor webhotellet. Plan for drift uten portalen (papirskjemaene kan lastes ned) |
| 13 | PHP-versjonen får ikke lenger sikkerhetsrettinger | 2 | 2 | 4 | Testet på PHP 8.3 og 8.4 | Bytt til PHP 8.4 eller nyere før 31.12.2027 |
| 14 | Feil i regelverksinnholdet | 2 | 2 | 4 | Militært innhold følger bare forskrift om militære landingsplasser og er generelt. EASA-innhold er hentet fra EAR-filen og kvalitetssikres av systemeier. BSL-registeret er ordrett forskriftstekst fra Lovdata | Revisjon etter avsnitt 5 i grunnlaget ved ny utgave |
| 15 | En BSL-plass vises feil i en eldre versjon etter tilbakerulling | 1 | 2 | 2 | BSL ligger bak en bryter for Driftsadministrator. En BSL-plass lagres med mil = false og easa = false, uten type, så eldre versjoner viser den uten innhold, aldri som militær. Veiledningen sier at man ikke går tilbake etter at en BSL-plass er opprettet | – |
| 16 | Militær eller EASA-plass får endret innhold uten at det er bestemt | 1 | 3 | 3 | Fasittest sammenligner innholdet for alle profiler med 1.4.0 ved hver endring. Fasiten lages bare på nytt etter en beslutning | – |
| 17 | Innhold eller vurderinger forsvinner når det militære innholdet byttes ut (1.4.0) | 1 | 3 | 3 | Innhold fra før blir plassens eget («Lokal · fra før 1.4.0»). Gammel matrise beholdes som plassens egen. Vurderinger mot punkter som ikke finnes lenger, vises under «Vurderinger fra tidligere register». Lagrede 5M- og HFACS-felt beholdes | Safety Manager går gjennom det lokale innholdet og fjerner det som ikke skal brukes |
| 18 | Min kalender viser frister fra en plass brukeren ikke har | 1 | 3 | 3 | Serveren leser bare plasser brukeren har tilgang til, og sender bare type, nummer, tittel, dato og plass. Driftsadministrator får ingenting. Testet i tilgangstestene | – |

## Kodegjennomgang 1.2.0

Gjennomgått: alle nye kall i API-et (`logo`, `logoPut`, `logoReset`, `testdataStatus`, `testdataDelete`, `testdataKeep`, `postsRebuild`, `weather`, `myData`).

- Alle unntatt `logo` krever innlogging med tofaktor. `logo` gir bare bildet som står på innloggingen.
- Endringer krever Driftsadministrator (`krevAdmin`), unntatt `weather` og `myData`, som bare gir data for brukerens egne landingsplasser og egen konto.
- `weather`: ICAO-koden må være fire bokstaver, og adressen til tjenesten kan ikke styres fra nettleseren. Det hindrer at serveren brukes til å hente andre adresser.
- `metaPut` kan ikke skrive `logo` eller `testdata`, så kontrollen ikke kan omgås.
- Alle nye tekster settes inn med `esc()` i nettleseren.

## Kodegjennomgang 1.4.0

Gjennomgått: det nye kallet `myCalendar` og rensingen av plassprofilen.

- `myCalendar` krever innlogging med tofaktor. Perioden må være to gyldige datoer. Driftsadministrator får en tom liste.
- Bare plasser i brukerens egen tilgangsliste leses, og arkiverte plasser hoppes over. Svaret har ikke beskrivelser, navn eller hvem som meldte.
- Plassprofilen renses på serveren: faste valg for plasstype, kodetall, kodebokstav, flygeregler, drift, kategori og innflyging, høyst 12 baner, datoer på formen ÅÅÅÅ-MM-DD. EASA-feltene lagres bare på EASA-plass, «knyttet til sivil flyplass» bare på militær plass.
- Alle nye tekster settes inn med `esc()` i nettleseren.
