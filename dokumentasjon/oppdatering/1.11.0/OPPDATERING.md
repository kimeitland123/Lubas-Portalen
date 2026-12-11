# Oppdater til LuBaS 1.11.0

Tar rundt 10 minutter. **Ikke rør** `config.php` eller mappen `data`.

## Last opp med WinSCP

1. Pakk ut `LuBaS-1.11.0-oppdatering.zip` på PC-en. Bruk mappen `ny`.
2. **Høyre side:** gå til `lpp-app`. **Venstre side:** gå til `ny/lpp-app`.
3. Merk `app.html` og `app.csp`, og dra dem over.
4. Dra `klient.json` over. Overskriv. Merk så `portal.csp` og `portal.html`, og dra dem over samtidig.
5. **Høyre side:** gå til `www/intern`. **Venstre side:** gå til `ny/intern`.
6. Dra mappen `app` over. Dra også `.htaccess` over og overskriv. Trykk Ctrl+Alt+H hvis du ikke ser den.

## Sjekk

1. Åpne portalen og trykk Ctrl+F5. Nederst i menyen står det **LuBaS 1.11.0 (testfase)**.
2. Åpne `https://lubas.eitlandgruppen.no/app/` på mobilen. Logg inn.
3. I Safari: Del → Legg til på Hjem-skjerm. I Chrome: meny → Legg til på startskjermen.

## Veien tilbake

Last opp filene i `tilbake` i samme rekkefølge, og slett mappen `www/intern/app`.
