# Oppdater til LuBaS 1.10.0

Del 1 og 2 tar rundt 10 minutter. Del 3 kan du gjøre senere.

**Ikke rør** `oppsett.php`, `.htaccess`, `config.php` eller mappen `data`.

## Del 1: Last opp med WinSCP

1. Pakk ut `LuBaS-1.10.0-oppdatering.zip` på PC-en. Bruk mappen `ny`.
2. Gå til `lpp-app` på begge sider (venstre: `ny/lpp-app`).
3. Dra mappene `migrasjoner`, `innhold`, `lib` og `cli` over. Trykk **Ja til alle**.
4. Dra `klient.json` over. Overskriv. Merk så `portal.csp` og `portal.html`, og dra dem over samtidig.

## Del 2: Sjekk at oppdateringen virker

1. Åpne portalen og trykk Ctrl+F5. Logg inn. Nederst i menyen står det **LuBaS 1.10.0 (testfase)**.
2. Første kall kjører migrasjon 7. Den tar en sikkerhetskopi først.
3. Gå til **Min oversikt**. Trykk **Tilpass startsiden** nederst. Flytt et felt og lagre.
4. Har du tilgang til flere plasser: trykk på navnet på plassen i menyen til venstre og bytt plass.
5. Åpne portalen på mobilen. Trykk **Meld fra** nederst. Ta et bilde og lukk skjemaet. Åpne igjen: utkastet er der.

## Del 3: E-post dagen før en frist

Krever at e-post er satt opp (1.9.0, del 3).

1. I Domeneshops kontrollpanel: finn planlagte oppgaver (cron) for webhotellet.
2. Legg inn en oppgave hver dag kl. 16:00 som kjører `php lpp-app/cli/fristvarsel.php`. Bruk full sti slik den står for `sikkerhetskopi.php`.
3. Neste dag viser loggen `varsel.frist` med hvor mange e-poster som ble sendt.

Finner du ikke cron hos Domeneshop, spør kundeservice. Uten cron sendes ingen e-post, og portalen virker som før.

## Veien tilbake

Mappen `tilbake` har filene fra 1.9.0. Last dem opp i samme rekkefølge. De nye kolonnene blir liggende og gjør ingen skade. Fjern cron-oppgaven.
