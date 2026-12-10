# Migrasjoner

*Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk.*

Hver endring i databasen er en nummerert fil her: `NNN-kort-navn.sql`. Versjon 1 er `schema.sql`.

- Serveren kjører filene som mangler, i rekkefølge, første gang noen bruker portalen etter en oppdatering. Hver fil kjøres én gang. Tabellen `skjemaversjon` viser hva som er kjørt.
- Før første fil kjøres, tar serveren en full sikkerhetskopi av databasen og filene. Feiler kopien, kjøres ingenting.
- Mens migrasjonen går, svarer portalen «Oppdateres, prøv igjen om litt». Nettleseren sender det som var under arbeid, på nytt.
- **Bare tillegg.** En migrasjon legger til tabeller, kolonner og indekser, og kan flytte eller kopiere data. Den sletter ikke data og fjerner ikke kolonner eller tabeller. Testen `test/migrasjoner.sh` stopper filer med `DROP`, `DELETE`, `TRUNCATE` eller `RENAME`.
- Skriv hver setning slik at den kan kjøres på nytt (`IF NOT EXISTS`). Setninger skilles med `;`.
- Forrige kodeversjon må virke med den nye databasen. Da er veien tilbake å laste opp forrige versjon.
