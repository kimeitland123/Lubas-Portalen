# Kopi utenfor webhotellet

Én gang i døgnet sender LuBaS en kryptert kopi av hele portalen på e-post. Blir webhotellet borte, kan portalen bygges opp igjen fra kopien.

Kopien kan bare åpnes med kopinøkkelen. Den er en liten fil som bare du har. Webhotellet kan lage kopien, men ikke åpne den.

## Det du gjør (cirka fem minutter, én gang)

Alt gjøres i portalen som Driftsadministrator. Du trenger ikke logge inn hos Domeneshop, og du trenger ingen ny konto.

Gå til **Sikkerhetskopi og lagring** og finn kortet **Kopi utenfor webhotellet**.

![Kortet før oppsett](bilder/kopi-1-start.png)

### Steg 1: Velg e-postadresse

1. Skriv en e-postadresse som **ikke** ligger hos Domeneshop, for eksempel en Gmail-adresse.
2. Skriv passordet ditt i feltet ved siden av.
3. Trykk **Lagre e-postadresse**.

### Steg 2: Lag kopinøkkelen

1. Skriv passordet ditt igjen.
2. Trykk **Lag kopinøkkel**. En fil som heter `lubas-kopinokkel-ÅÅÅÅMMDD.txt` lastes ned.
3. Lagre filen to steder, for eksempel på PC-en og på en minnepinne.

![Kopinøkkelen er laget](bilder/kopi-2-nokkel.png)

Viktig:

- Uten filen kan ingen åpne kopiene. Den kan ikke lastes ned igjen.
- Ikke send filen på e-post, og ikke legg den på webhotellet.

### Steg 3: Test

Trykk **Send kopi nå**. Etter litt kommer en e-post med kopien som vedlegg. Sjekk innboksen, og søppelpost hvis den ikke kommer.

![Kopien er sendt](bilder/kopi-3-sendt.png)

Ferdig. Fra nå av kommer det en e-post hver dag, første gang noen bruker portalen. La e-postene ligge.

## Hva skjer hvis noe går galt

- Feiler kopien, får du en e-post om det. Portalen prøver igjen etter seks timer.
- Status for siste kopi står alltid på kortet.

## Kontrollsum for loggen

Hver e-post har en linje og en kontrollsum for loggen. Vil du sjekke at ingen har endret loggen i ettertid, åpner du **Kontroller loggen mot en e-post** på kortet og skriver dem inn. Dette er frivillig.

## Hvis portalen må bygges opp igjen

Dette gjør den som drifter portalen, ikke du. Gi dem den nyeste kopien fra e-posten og kopinøkkelfilen.

1. Pakk opp kopien på en PC: `php server/app/cli/dekrypter-kopi.php LUBAS-….tar.gz.lubas lubas-kopinokkel-….txt`
2. Pakk opp `.tar.gz`-filen. Den har hele databasen (`database/…json`), opplastede filer (`filer-….tar.gz`) og nøklene (`nokler/`).
3. Installer LuBaS på nytt og legg dataene tilbake etter `DRIFT.md`, avsnittet «Webhotellet er borte». Det går med siden `gjenopprett.php`, uten skall. Legg nøklene i `data/nokler/` og filene i `data/filer/`.

## Hva kan vente

- **Eget lagringssted** (planlagt neste steg, Liam 11.12.2026). Kopien lastes da i tillegg opp til en lagringstjeneste utenfor webhotellet. Det trengs når kopien blir større enn 15 MB, som er for stort for e-post. Koden for dette finnes allerede (`offsite_*` i `config.php`), så ingenting må gjøres om.
- **Cron hos Domeneshop** trengs ikke. Kopien lages første gang portalen brukes hver dag. Vil du at den skal lages om natten også når ingen bruker portalen, kan driftspersonen legge `cli/sikkerhetskopi.php` i cron senere.
