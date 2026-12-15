# LuBaS 1.115.0: endringer

Mål: SaaS-modellen for toppnivået, godkjent av Liam 15.12.2026. Toppnivået har nå tre nivåer: Driftsadministrator (EitlandGruppen), Top-administrator (kunden) og Administrator (per landingsplass). Migrasjon 18 legger bare til. Ingen data endres eller slettes.

## Master Admin heter Driftsadministrator

- Tilgangsnivået er det samme som før, med verdien `admin` i databasen. Bare navnet i portalen, veiledningene, meldingene fra serveren og driftsdokumentene er endret.
- Driftsadministrator er EitlandGruppen. Den ser ikke innholdet på landingsplassene, som før.

## Nytt tilgangsnivå: Top-administrator

- Top-administrator er kundens øverste administrator. Bare Driftsadministrator gir tilgangsnivået, og velger kunden personen hører til. Tildelingen logges med hvem, når og henvisning.
- Top-administrator oppretter og endrer brukere, gir funksjonen Administrator og registrerer rollene på alle kundens landingsplasser. Nullstiller passord og tofaktor for kundens brukere.
- Top-administrator ser ikke innholdet i SMS, dokumentasjonen eller samsvarsovervåkingen, og kan ikke eksportere en landingsplass. Innsyn for en person gir opplysningene om personen, uten poster fra landingsplassene og uten logg.
- Top-administrator ser aldri plasser eller brukere hos andre kunder, og kan ikke lage en Driftsadministrator eller en ny Top-administrator.
- Alt sjekkes på serveren (`Tilgang::topAt`, `Tilgang::administrerbar`, `Tilgang::sjekkTildeling`). Portalen viser bare Brukere og organisasjon, Veiledning og Meld feil eller forslag.
- Avdelinger, stedfortredere og innstillingene for SMS settes fortsatt av Administrator på hver plass.

## Migrasjon 18

- `018-top-administrator.sql` legger til kolonnen `brukere.kunde_id`. Den er tom for alle eksisterende brukere.
- Forrige versjon leser ikke kolonnen. En bruker med tilgangsnivået `topadm` får ingen data i forrige versjon.

## Annet

- Versjonsnummeret nederst i menyen viser riktig versjon. Det stod 1.112.0 i 1.113.0 og 1.114.0.

## Tester

- Ny test `test/top-administrator.php` (42 sjekker, tillatt og nektet for hver regel), med i `test/kjor-tester.sh`.
- Nettlesertesten har en del for Top-administrator: oppretting av Driftsadministrator, innlogging, meny uten SMS, brukerliste og ny bruker.
- `test/migrasjoner.sh` sjekker at migrasjon 18 legger til kolonnen uten å miste brukere.
