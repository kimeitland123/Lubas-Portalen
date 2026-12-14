# LuBaS 1.114.0: endringer

Mål: to sikkerhetsrettinger i tilgangen på serveren, fra gjennomgangen av hele LuBaS 14.12.2026. Godkjent av Liam 14.12.2026. Bygget på 1.112.0 (PR 78). Ingen migrasjon, og ingen data endres eller slettes.

## Første lagring av SMS

- **Før:** den første lagringen på en plass uten SMS-register hoppet over alle sjekkene på serveren, fordi det ikke fantes noe å sammenligne med. En vanlig bruker som lagret før Safety Manager, kunne gjøre seg selv til stedfortreder for Safety Manager, gi seg «se alle saker» og bli avdelingsleder.
- **Nå:** bare ledelsen på plassen og Administrator tar SMS i bruk. Andre får beskjeden «SMS er ikke tatt i bruk på landingsplassen ennå. Safety Manager eller Administrator tar det i bruk først.» Lesetilgang ble stoppet også før.
- Hvor: `Sms::endreTx` i `server/app/lib/sms.php`.

## Navn under Min profil

- **Før:** eldre saker og poster uten id på personen kjennes igjen på navn. En bruker kunne gi seg selv navnet til en annen bruker og få innsyn i og endre slike poster.
- **Nå:** et nytt navn kan ikke være det samme som en annen brukers, uten hensyn til store bokstaver og mellomrom. Gjelder Min profil og når Administrator endrer navnet. Navn som er like fra før, får stå, og samme navn kan lagres på nytt.
- Hvor: `Profil::lagre` og `Profil::adminEndre` i `server/app/lib/brukeradmin.php`.

## Tester

- Ny test `test/forste-lagring.php` (16 sjekker), med i `test/kjor-tester.sh`. Den viste begge hullene før rettingen.
