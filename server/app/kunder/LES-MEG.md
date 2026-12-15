# Kunder (1.26.0)

Hver kunde har én fil her: `<kode>.php`. Koden er kundens korte navn, med små bokstaver, tall og bindestrek (3–40 tegn), for eksempel `fjellbu`.
Filen inneholder databasepassordet og ligger bare på serveren, aldri i versjonskontroll, e-post eller chat.

Mal: `eksempel-kunde.txt`. Kopier den til `<kode>.php` og fyll inn.

- Hver kunde skal ha sin egen database og sin egen datamappe. Portalen stopper hvis to kunder deler noen av dem.
- Adressen (for eksempel `fjellbu.eitlandgruppen.no`) legges til i Domeneshops kontrollpanel og peker til samme mappe som portalen.
- Bruk et nøytralt kortnavn i adressen, ikke kundens fulle navn. Adressene står i offentlige sertifikatlogger.
- Når filen er på plass: `php cli/installer.php --kunde=<kode>` og `php cli/opprett-master-admin.php --kunde=<kode> <e-post> "<navn>"`.
- Uten filer her virker portalen som før, med databasen i config.php (testmiljøet).
- Når det finnes kunder, må kommandolinjen for testmiljøet ha `LPP_FELLES=1` foran, for eksempel `LPP_FELLES=1 php cli/migrer.php`.
- Master Admin i testmiljøet ser alle kundene under **Sikkerhetskopi og lagring → Drift av kunder** (1.29.0), uten kundedata.

**Fra 1.116.0:** nye kunder legges i driftsinstallasjonen `lpp-app-drift`, adskilt fra testmiljøet. Følg `dokumentasjon/NY-KUNDE.md`. Første bruker hos kunden er en Top-administrator, opprettet av Driftsadministrator.
