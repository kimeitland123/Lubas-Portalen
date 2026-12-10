# Oppdater til LuBaS 1.1.0

*Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk.*

Dette tar rundt 10 minutter. Portalen kan være i bruk mens du laster opp.

**Ikke rør** `config.php`, `oppsett.php`, `.htaccess` eller mappen `data`. De er ikke med i pakken.

## Last opp med WinSCP

1. Pakk ut `LuBaS-1.1.0-oppdatering.zip` på PC-en. Bruk mappen `ny`.
2. Logg inn på webhotellet i WinSCP som før.
3. Gå til `lpp-app` på begge sider (venstre: `ny/lpp-app`).
4. Dra mappen `migrasjoner` over. Den er ny.
5. Dra mappene `lib` og `cli` over. Trykk **Ja til alle** for å overskrive.
6. Dra `bootstrap.php` og `schema.sql` over. Overskriv.
7. Gå til `www/intern` på serveren og `ny/intern` på PC-en. Dra `api.php` og `index.php` over. Overskriv.
8. Tilbake i `lpp-app`: dra `klient.json` over. Overskriv.
9. Merk `portal.csp` og `portal.html` (Ctrl + klikk). Dra dem over samtidig. Overskriv.

## Sjekk etterpå

1. Gå til https://eitlandgruppen.no/intern/ og trykk Ctrl+F5.
2. Logg inn. Nederst i menyen står det **LuBaS 1.1.0 (testfase)**.
3. Kortene for landingsplassene viser status og antall, ikke navn og ikke «Åpne SMS».
4. I WinSCP finnes en ny fil i `lpp-app/data/sikkerhetskopi` med navn som slutter på `for-oppdatering.json`. Det er kopien serveren tok før databasen ble endret.
5. Master Admin → Logg viser en linje om migrering.

Står det «Portalen oppdateres» i mer enn et par minutter, last siden på nytt. Står det «sikkerhetskopien feilet», er ingenting endret. Si fra til meg.

## Veien tilbake

Mappen `tilbake` har de samme filene fra versjon 1.0.0. Last dem opp i samme rekkefølge (trinn 5 til 9). Mappen `migrasjoner` og filen `lib/migrering.php` kan bli liggende. Databasen er bare utvidet, så den forrige versjonen virker med den.

Dataene blir liggende når du går tilbake. Må dataene hentes fra sikkerhetskopien, si fra. Det gjøres med `cli/gjenopprett.php` og krever SSH.
