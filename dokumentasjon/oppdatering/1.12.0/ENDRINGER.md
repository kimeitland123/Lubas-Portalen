# LuBaS 1.12.0: endringer

Heli-utgaven av LuBaS APP, og nye navn på faste avdelinger. Beslutningene står i prosjektgrunnlaget (Liam 11.12.2026).

| Hva | Hvor |
|---|---|
| Heli-utgaven gjelder på plasser med plasstype «Helikopterplass». Merket «Heli» øverst. Fanene er Start, Inspeksjon, Kalender og Mer | `kilde/app.js` |
| `heli.eitlandgruppen.no` åpner appen direkte og velger en helikopterplass først. Portalen nås der på `/index.php` | `public/.htaccess`, `kilde/app.js` |
| Startsiden: stort statuskort, vakten («Start vakten», «Ta over vakten», «Avslutt vakten»), fliser for daglig inspeksjon, lys før mørke, sektorer og «Sett status», og «Før flyging» | `kilde/app.js` |
| Status for plassen settes av ledelsen eller den som har vakten. Samme regler som i SMS: årsak ved restriksjoner, undersøkelse og tiltak før drift igjen | `kilde/app.js` |
| Inspeksjon: alle aktive kontroller med frist, regnet som i SMS. Registrering med dato, resultat og merknad. Avvik blir en sak til avdelingen som eier kontrollen | `kilde/app.js` |
| Sektorer med kompass: navn, retning, åpen eller stengt, årsak, til dato og sist inspisert. Ledelsen endrer dem. Lagres i SMS (`heliSektorer`) | `kilde/app.js` |
| «Før flyging»: status, vakt, sektorer, siste inspeksjon og vær. «LuBaS gir aldri klarering. Fartøysjefen avgjør.» | `kilde/app.js` |
| Nattmodus (mørke farger), huskes på telefonen | `kilde/app.html`, `kilde/app.js` |
| Vakt, status, sektorer og inspeksjoner gir innførsel i journalen og i loggen | `kilde/app.js` |
| Faste avdelinger for nye plasser: Flyplassdrift heter nå Operativ avdeling, Vakt og sikring heter Vakthold/Sikkerhet, Teknisk støtte – bakkeutstyr heter Teknisk avdeling. Samme id som før, så ingenting blir borte | `kilde/sms.html` |
| Ren restart: veiledning i `LES-MEG-FØRST-RESTART.md` i installasjonspakken | `dokumentasjon/RESTART.md`, `bygg/pakk.sh` |

Ingen endring i databasen. Nye data (`heliVakt`, `heliSektorer`) ligger i SMS-registeret for plassen.

## Tester

`test/nett.js`: Heli-startsiden, start og slutt på vakten med journal, status satt fra appen, sektor lagret og vist i kompasset, inspeksjon registrert, «Før flyging» og nattmodus.
