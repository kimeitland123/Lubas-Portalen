# LuBaS 1.11.0: endringer

LuBaS APP for mobil. Beslutningen står i prosjektgrunnlaget (Liam 11.12.2026): appen følger mobilskissen med portalens farger, skrift og komponenter.

| Hva | Hvor |
|---|---|
| Egen app på adressen `/app` (for eksempel `https://lubas.eitlandgruppen.no/app/`). Kan legges på hjemskjermen. Åpner uten nett | `kilde/app.html`, `kilde/app.js`, `public/app/` |
| Samme innlogging, økt og server som portalen. Første innlogging, nytt passord og ny tofaktor gjøres i portalen. Master Admin bruker portalen | `kilde/app.js` |
| Startside: status for plassen og «Venter på deg» alltid. Vær, kalender, mine meldinger, siste inspeksjon og ledelsens tall etter brukerens valg, samme valg som i portalen | `kilde/app.js` |
| «Meld fra»: hva, hvor, når, bilder (høyst tre, forminsket, uten posisjon i filen), konfidensielt, type. Utkast lagres mens brukeren skriver. Engelsk skjema | `kilde/app.js` |
| Meldinger som ikke kommer fram, lagres på telefonen og sendes av seg selv når det er nett | `kilde/app.js` (IndexedDB) |
| Kalender (60 dager og det som er over frist), dokumenter (gjeldende versjon), Min side med bytt plass, e-post før frist og språk | `kilde/app.js` |
| Appen har egen sikkerhetsregel med hash for skriptet. Nettleseren får bare data fra plassene brukeren har tilgang til, som før | `bygg/bygg.py`, `public/app/index.php` |
| `.htaccess` slipper gjennom appens filer og `nullstill-admin.php` | `public/.htaccess` |

Ingen endring i databasen.

## Tester

`test/nett.js`: appens sikkerhetsregel, startsiden, utkast, «Meld fra» lagret i SMS med rapportør og status, melding uten nett som sendes én gang når nettet er tilbake, tilpasset startside, ingen feil i konsollen, og at appen uten innlogging bare viser innloggingen.
