# Oppdater til LuBaS 1.3.0

Dette tar rundt 15 minutter. Pakken har med alt siden 1.0.0, som ligger på serveren nå. Last opp bare denne.

**Ikke rør** `config.php`, `oppsett.php`, `.htaccess` eller mappen `data`. De er ikke med i pakken.

## Del 1: Last opp med WinSCP

1. Pakk ut `LuBaS-1.3.0-oppdatering.zip` på PC-en. Bruk mappen `ny`.
2. Logg inn på webhotellet i WinSCP som før.
3. Gå til `lpp-app` på begge sider (venstre: `ny/lpp-app`).
4. Dra mappen `migrasjoner` over. Den er ny. Trykk **Ja til alle** hvis WinSCP spør.
5. Dra mappene `lib` og `cli` over. Trykk **Ja til alle** for å overskrive.
6. Dra `bootstrap.php` og `schema.sql` over. Overskriv.
7. Gå til `www/intern` på serveren og `ny/intern` på PC-en. Dra `api.php` og `index.php` over. Overskriv.
8. Tilbake i `lpp-app`: dra `klient.json` over. Overskriv.
9. Merk `portal.csp` og `portal.html` (Ctrl + klikk). Dra dem over samtidig. Overskriv.

## Del 2: Sjekk at oppdateringen virker

1. Gå til https://eitlandgruppen.no/intern/ og trykk Ctrl+F5.
2. Logg inn. Nederst i menyen står det **LuBaS 1.3.0 (testfase)**.
3. I WinSCP finnes en ny fil i `lpp-app/data/sikkerhetskopi` med navn som slutter på `for-oppdatering.json`. Det er kopien serveren tok før databasen ble endret.
4. Master Admin → Logg viser linjer om migrering. Databaseversjonen er nå 4.

Står det «Portalen oppdateres» i mer enn et par minutter, last siden på nytt. Står det «sikkerhetskopien feilet», er ingenting endret. Si fra til meg.

## Del 3: Slett testdataene

Gjør dette før dere legger inn ekte data. Det kan bare gjøres én gang.

1. Gå til **Sikkerhetskopi og lagring**. Øverst står kortet **Testdata fra testfasen**.
2. Trykk **Slett testdataene …**, skriv `SLETT TESTDATA` og trykk **Slett testdataene nå**.
3. Serveren tar en sikkerhetskopi først. Så slettes landingsplassene og alt som er registrert på dem. Brukerne, de sentrale innstillingene og loggen beholdes. Journalen kan ikke slettes, men vises ikke lenger.
4. Vil du heller beholde dataene, trykk **Behold dataene**. Da forsvinner valget.

## Del 4: Sett opp den første ekte landingsplassen

Følg veiledningen **Sett opp systemet klart til bruk**. Den ligger under **Veiledning** i portalen, og har ti steg fra Master Admin oppretter plassen til plassen er satt i drift.

## Del 5: Prøv nasjonal godkjenning (BSL) når du vil

BSL er slått av etter oppdateringen. Alt annet virker som før.

1. Gå til **Sikkerhetskopi og lagring** og trykk **Slå på BSL**.
2. Gå til **Landingsplassregister** → **Legg til landingsplass**. Kryss av for **Nasjonal godkjenning (BSL)**. Ta bort krysset for militær hvis plassen bare er sivil.
3. Velg plasstype, godkjenning og flygeregler. Trykk **Legg til type** for hvert fly eller helikopter som bruker plassen. Kategori, størrelse og utformingsforskrift regnes ut.
4. Trykk **Lagre landingsplass**.

Bare BSL E 4-4 er kontrollert mot ordrett tekst. Resten av BSL-registeret står som «Venter på kildetekst» til forskriftene er lastet opp og kvalitetssikret.

## Ta vare på dette

- **Mappen `lpp-app/data/nokler`** lages første gang noen melder anonymt. Den har nøkkelen som krypterer navnet i anonyme meldinger. Ta en kopi av mappen til et trygt sted. Uten den kan navnene ikke leses etter en gjenoppretting.
- **Logoen** byttes under Sikkerhetskopi og lagring. Serveren trenger bildestøtte (GD). Den er vanligvis slått på hos Domeneshop. Mangler den, sier portalen fra, og ingenting lagres.
- **Været** hentes fra api.met.no. Mangler ICAO-koden på landingsplassen, vises ikke været.
- **E-postvarsel** sendes fra `noreply@eitlandgruppen.no`. Havner varslene i søppelpost, må domenet få en SPF-oppføring hos Domeneshop.

## Veien tilbake

**Gå ikke tilbake etter at en BSL-plass er opprettet.** Eldre versjoner viser plassen uten innhold (aldri som militær). Gjør du det likevel, slett BSL-plassen først.

Mappen `tilbake` har de samme filene fra versjon 1.0.0. Last dem opp i samme rekkefølge (del 1, trinn 5 til 9). Mappen `migrasjoner` og de nye filene i `lib` kan bli liggende. Databasen er bare utvidet, så den forrige versjonen virker med den.

Har du slettet testdataene, kommer de ikke tilbake med veien tilbake. De ligger i sikkerhetskopien fra før slettingen.
