# LuBaS 1.7.0 (testfase) – endringer

Dato: 11.12.2026. Forrige versjon: 1.6.0.

Grunnlag: Liams beslutninger 11.12.2026, punkt K9, K10, K11 og SM-punktene i K19 (prosjektgrunnlaget avsnitt 2a), og D4, D7 og D11 (avsnitt 2b).

## Administrator for operatøren (K10)

- Ny funksjon «Administrator for operatøren», per landingsplass. Bare Master Admin kan gi den.
- Administratoren lager brukere og registrerer roller på plassen, også Safety Manager, med henvisning til dokumentet. Det samme kan Safety Manager.
- Administratoren ser ikke fortrolige felt (anonym rapportør, rettferdig kultur). Det gjør bare Safety Manager.
- Ny plass: Master Admin velger administratoren, ikke Safety Manager. Kryss av for «Er også Safety Manager» når det er samme person.

## Systemstatus og klarsjekk (K9)

- En plass er «Under oppsett» til ledelsen trykker «Ta systemet i bruk». Da står den som «I bruk».
- Klarsjekken: Safety Manager, landingsplassjef eller accountable manager, compliance monitoring manager (EASA), Luftfartstilsynets aksept (BSL), akseptkriterier, minst én avdeling og alle kontroller og møteforum valgt.
- «Ikke aktivert» heter nå «Ikke lagt inn i LuBaS». Med en dato fram i tid står punktet som planlagt.
- Statusen vises på kortene, i sammenligningen og i ledelsens oversikt.

## Safety Manager (K11 og SM-punktene)

- Rollen heter Safety Manager i LuBaS. Utskrifter og dokumenter viser også tittelen i regelverket: «person med særlig ansvar for styringssystemet» (militær, § 6), «safety manager» (ADR.OR.D.015(c)) og «person som utøver sikkerhetsstyringsfunksjonen» (BSL, FOR-2003-08-21-1068 § 6).
- Avdelinger og roller har et nytt felt for Safety Manager: hvem som er registrert, Luftfartstilsynets aksept på BSL-plasser (§ 6 (3)) og «Overlever Safety Manager-rollen». Overleveringen lister åpne saker og risikovurderinger og føres i journalen.
- Kompetansekravet for Safety Manager (AMC1 ADR.OR.D.015(c)) og Safety Review Board på EASA-plasser fantes fra før og er uendret.

## Ledelsens oversikt og kort med status (D7, D11)

- Forsiden viser «Ledelsens oversikt» for ledelsen: per plass status, risikovurderinger som venter på din beslutning, risiko høy eller intolerabel som ikke er akseptert, tiltak over frist og sikkerhetsindikatorene med pil for endring fra måneden før.
- Kortene viser status og antall for alle brukere, for egne plasser. Master Admin ser fortsatt bare anonymiserte tall («under 5»).
- Endring fra tidligere regel: Safety Manager og andre brukere kan nå hente status og tall for egne plasser. Tidligere var det bare Master Admin. Ingen får tall fra plasser de ikke har tilgang til. Tilgangstesten er endret tilsvarende.

## Min oversikt (D4)

- Varsler og «Gjør nå» er slått sammen til «Venter på deg». Ingenting står to ganger.
- «Helsesjekk» heter «Mangler i oppsettet». Min oversikt viser bare antallet, og listen står under Sikkerhetsbilde.

## Rollekombinasjoner

- Regel rk15 (BSL) gjelder bare landingsplasser til allmenn bruk (FOR-2003-08-21-1068 § 2 (1)). Henvisning to: BSL A 1-1 pkt. 4.5–4.6.

## Database

Ingen ny migrasjon.

## Tester

Nye tilgangstester for administratoren for operatøren og for status per plass. Alle tester er grønne, også nettleseren og WCAG-sjekken.
