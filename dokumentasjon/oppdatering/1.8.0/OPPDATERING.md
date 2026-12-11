# Oppdater til LuBaS 1.8.0

Dette tar rundt 10 minutter. Du kan oppdatere fra hvilken som helst tidligere versjon: pakken har alle programfilene.

**Ikke rør** `config.php`, `oppsett.php`, `.htaccess` eller mappen `data`. De er ikke med i pakken.

## Del 1: Last opp med WinSCP

1. Pakk ut `LuBaS-1.8.0-oppdatering.zip` på PC-en. Bruk mappen `ny`.
2. Gå til `lpp-app` på begge sider (venstre: `ny/lpp-app`). `lpp-app` ligger i hjemmemappen, ved siden av `www`.
3. Dra mappene `migrasjoner` og `innhold` over. Trykk **Ja til alle**.
4. Dra mappene `lib` og `cli` over. Trykk **Ja til alle**.
5. Dra `bootstrap.php` og `schema.sql` over. Overskriv.
6. Gå til `www/intern` på serveren og `ny/intern` på PC-en. Dra `api.php` og `index.php` over. Overskriv.
7. Tilbake i `lpp-app`: dra `klient.json` over. Overskriv.
8. Merk `portal.csp` og `portal.html`. Dra dem over samtidig. Overskriv.

## Del 2: Sjekk at oppdateringen virker

1. Åpne portalen og trykk Ctrl+F5.
2. Logg inn. Nederst i menyen står det **LuBaS 1.8.0 (testfase)**.
3. Åpne en plass. Menyen viser plassens navn, ikke «SMS».

## Veien tilbake

Mappen `tilbake` har filene fra 1.7.0. Last dem opp i samme rekkefølge. Databasen er ikke endret.

Går du tilbake:
- Forumet heter LG og vises som et lokalt forum.
- Feltene for årsaksgruppe, kanal og kvittering blir liggende, men vises ikke.
