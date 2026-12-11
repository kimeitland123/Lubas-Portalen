# Oppdater til LuBaS 1.7.0

Dette tar rundt 10 minutter. Serveren må ha 1.6.0 før du starter.

**Ikke rør** `config.php`, `oppsett.php`, `.htaccess` eller mappen `data`. De er ikke med i pakken.

## Del 1: Last opp med WinSCP

1. Pakk ut `LuBaS-1.7.0-oppdatering.zip` på PC-en. Bruk mappen `ny`.
2. Gå til `lpp-app` på begge sider (venstre: `ny/lpp-app`).
3. Dra mappene `migrasjoner` og `innhold` over. Trykk **Ja til alle**.
4. Dra mappene `lib` og `cli` over. Trykk **Ja til alle**.
5. Dra `bootstrap.php` og `schema.sql` over. Overskriv.
6. Gå til `www/intern` på serveren og `ny/intern` på PC-en. Dra `api.php` og `index.php` over. Overskriv.
7. Tilbake i `lpp-app`: dra `klient.json` over. Overskriv.
8. Merk `portal.csp` og `portal.html`. Dra dem over samtidig. Overskriv.

## Del 2: Sjekk at oppdateringen virker

1. Gå til https://eitlandgruppen.no/intern/ og trykk Ctrl+F5.
2. Logg inn. Nederst i menyen står det **LuBaS 1.7.0 (testfase)**.

## Del 3: Utpek administratoren for operatøren

1. Logg inn som Master Admin og gå til **Brukere**.
2. Velg personen, og kryss av **Administrator for operatøren** under plassen.
3. Skriv henvisning til avtalen eller bestillingen. Trykk **Lagre**.

## Veien tilbake

Mappen `tilbake` har filene fra 1.6.0. Last dem opp i samme rekkefølge. Databasen er ikke endret.

Går du tilbake, mister administratoren for operatøren tilgangen til brukeradministrasjonen. Funksjonen står fortsatt i databasen.
