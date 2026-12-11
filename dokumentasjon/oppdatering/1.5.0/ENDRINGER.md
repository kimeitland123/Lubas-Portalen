# LuBaS 1.5.0 (testfase) – endringer

Dato: 11.12.2026. Forrige versjon: 1.4.0.

Grunnlag: Liams beslutninger 11.12.2026 etter den eksterne fagvurderingen, punkt K2, K8, K10 (delvis) og K16. Se prosjektgrunnlaget, avsnitt 2a.

## Roller per landingsplass (K2)

- Ledelsesrollene (Safety Manager, landingsplassjef, LPOS, accountable manager, compliance monitoring manager) gjelder nå én landingsplass om gangen.
- En person kan være Safety Manager på Alfa og landingsplassjef på Bravo. Før gjaldt rollen alle plassene personen hadde tilgang til.
- Serveren sjekker rollen på plassen: SMS-tilgang for ledelsen, innboks, samsvarsvurdering, varsler, kalender og hvem som kan administrere brukere.
- En Safety Manager kan bare endre roller på plasser der hen selv er Safety Manager.
- En rolle kan bare gis på en plass personen har tilgang til.
- Brukerlisten viser én rad med funksjoner for hver landingsplass.

## Henvisning til dokumentet (K10, første del)

- En ny rolle må registreres med henvisning til dokumentet personen er utpekt i, for eksempel «Flyplassmanual kap. 1.3».
- Henvisningen lagres på rollen og står i loggen.
- En rolle som tas bort, får sluttdato. Den står fortsatt i historikken.
- Administrator for operatøren kommer i 1.7.0.

## Kunder og bestilling (K8)

- Ny tabell for kunder. Alle plasser fra før hører til «Kunde 1». Gi kunden riktig navn under Landingsplassregister → Kunder.
- Master Admin fører avtale, databehandleravtale, kontaktperson og om kunden er militær.
- Ny plass, endret regelverk, endret kunde og endret «mindre kompleks organisasjon» krever «Bestilt av» og «Henvisning til bestillingen». Uten dem lagres ingenting.
- Bestillingene står på plassen under «Tidligere bestillinger» og i loggen.

## Plasstype for alle plasser (K16)

- Plasstype (flyplass eller helikopterplass) gjelder militære plasser også. Plasser fra før blir flyplass til noen endrer det.
- EASA-plasser er alltid flyplass.

## Database

- Migrasjon 5 legger til tabellene `kunder` og `roller` og kolonnen `kunde_id` på `landingsplasser`. Ingenting slettes.
- Rollene fra før kopieres til hver plass personen har tilgang til. Henvisningen blir «Overført fra tidligere versjon». Gå gjennom dem og rett der det trengs.
- Kolonnen `funcs` på brukeren holdes oppdatert med alle rollene personen har et sted. Den forrige versjonen bruker den.

## Tester

- Tilgangstestene har ny del «Roller per landingsplass»: roller per plass, henvisning påkrevd, ingen roller på plass uten tilgang, Safety Manager på én plass kan ikke dele ut roller på en annen, og historikken beholdes.
- Ny plass uten bestilling avvises.
- Alle tester er grønne: tilgang, nettleser, oppsett og migrasjoner.
