# Oppdater fra 1.14.0 til LuBaS 1.16.0

Pakken har alt etter 1.14.0: ny innlogging (1.15.0), BSL-registeret og norske EASA-navn, SMS i egne tabeller (K18) og Min profil. Ingen data slettes.

Det tar rundt 10 minutter. **Ikke rør** `config.php`, `.htaccess`, `oppsett.php` eller mappen `data`.

## Før du starter

1. Logg inn i portalen som Master Admin.
2. Gå til **Sikkerhetskopi og lagring** og trykk **Ta sikkerhetskopi nå**.

## Last opp med WinSCP

1. Pakk ut `LuBaS-1.16.0-oppdatering.zip` på PC-en. Du bruker bare mappen `ny`.
2. **Venstre side:** gå til `ny/lpp-app`. **Høyre side:** gå til `lpp-app` (ved siden av `www`).
3. Merk alt på venstre side (`Ctrl + A`) og dra det over. Trykk **Ja til alle** når WinSCP spør om å overskrive.
4. **Venstre side:** gå til `ny/intern`. **Høyre side:** gå til `www/intern`.
5. Merk alt på venstre side og dra det over. Trykk **Ja til alle**.

## Sjekk at det virker

1. Åpne `https://eitlandgruppen.no/intern/` og trykk `Ctrl + F5`. Logg inn.
2. Første gang tar serveren en sikkerhetskopi og oppdaterer databasen. Står det «Portalen oppdateres», venter du et halvt minutt.
3. Nederst i menyen står det **LuBaS 1.16.0 (testfase)**.
4. Trykk **Min profil** nederst i menyen. Skriv fullt navn og lagre.
5. Åpne en sak du laget før oppdateringen. Den er der som før.

## Ta vare på dette

Mappen `lpp-app/data/nokler` lages nå hvis den ikke finnes. Den trengs for å lese tofaktor og navn i konfidensielle meldinger. Ta den med når du tar sikkerhetskopier hjem.

## Veien tilbake

Last opp filene i `tilbake` på samme måte. Databasen er bare utvidet. Etter tilbakeføring må alle sette opp tofaktor på nytt, fordi 1.14.0 ikke leser de krypterte nøklene. Spør før du går tilbake.
