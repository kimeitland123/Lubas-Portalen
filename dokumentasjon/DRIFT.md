# Drift av LuBaS-portalen

Denne veiledningen er for den som drifter portalen på webhotellet hos Domeneshop. Den sier hva som skjer av seg selv, hva du sjekker fast, og hvordan du legger tilbake en sikkerhetskopi.

Skriv aldri passord eller nøkler i e-post, chat eller dokumenter. De skal bare inn i kontrollpanelet, i WinSCP og i `config.php` på serveren.

---

## Dette skjer av seg selv

| Hva | Når | Hvor |
|---|---|---|
| Daglig sikkerhetskopi | Første gang noen bruker portalen hver dag | `lpp-app/data/sikkerhetskopi`, filer som slutter på `-daglig.json` |
| Kopi før oppdatering | Før databasen endres i en ny versjon. Feiler kopien, endres ingenting | Samme mappe, `-for-oppdatering.json` |
| Kopi utenfor webhotellet | Én gang i døgnet, kryptert, på e-post (se `KOPI-UTENFOR.md`) | Din e-post |
| Rydding av kopier | Hver dag | Daglige kopier: de 30 siste beholdes. Andre kopier: slettes etter 90 dager, men de tre nyeste beholdes alltid |

Alle kopiene på serveren er **fulle kopier** (fra 1.23.0). De har hele databasen, også loggen og passordene (som hash, ikke i klartekst). De kan legges tilbake slik det står lenger ned. Behandle dem like varsomt som portalen.

## Sjekkliste

### Hver uke (2 minutter)

1. Logg inn som Driftsadministrator. Gå til **Sikkerhetskopi og lagring**.
2. Se på kortet **Kopi utenfor webhotellet**. Status skal være grønn og fra i dag eller i går.
3. Sjekk at e-posten med kopien har kommet.

4. Har du kunder med egen database (1.26.0): se på kortet **Drift av kunder** øverst, i testmiljøet. Alle kunder skal stå som «Oppdatert», og siste kopi skal være fra i dag eller i går.

### Hver måned (10 minutter)

1. Under **Sikkerhetskopi og lagring**: trykk **Sjekk loggen**. Det skal stå at loggen er hel.
2. Ta en kopi hjem. I WinSCP, høyre side: gå til `lpp-app/data`. Dra mappene `sikkerhetskopi`, `filer` og `nokler` over til en kryptert mappe på PC-en.

### Hvert halvår (45 minutter)

1. Gjør **øvelsen** under: legg tilbake en kopi i et eget øvingsmiljø.
2. Sjekk PHP-versjonen hos Domeneshop (se under).

### Ved ny versjon

1. Følg `OPPDATERING.md` i pakken.
2. Sjekk versjonsnummeret nederst i menyen.
3. Sjekk at det har kommet en ny fil som slutter på `-for-oppdatering.json` i `lpp-app/data/sikkerhetskopi`.
4. Har du kunder: logg inn i testmiljøet, gå til **Sikkerhetskopi og lagring** og trykk **Oppdater alle kunder**. Hver kunde får kopi før oppdateringen, i sin egen mappe. Feiler én, står feilen på linjen, og de andre fortsetter. Kundene oppdateres også av seg selv ved første innlogging, men knappen gjør det med en gang og viser resultatet.

---

## PHP-versjonen

Portalen kjører på PHP 8.3. Den er testet på PHP 8.3, 8.4 og 8.5 ved hver endring.

Domeneshop oppgir at de støtter PHP 8.3 til høsten 2026. Når Domeneshop tilbyr 8.4, bytter du:

1. I kontrollpanelet: **Mine domener** → **eitlandgruppen.no** → fanen **Webhotell** → **Vis/endre** på linjen PHP.
2. Velg 8.4 og klikk **Oppdater**. Det kan ta 20 minutter.
3. Logg inn i portalen. Åpne SMS på en landingsplass, og lagre en endring.
4. Virker noe ikke, bytter du tilbake til 8.3 på samme måte, og sier fra.

PHP 8.3 får sikkerhetsrettinger til 31.12.2027. Portalen skal være flyttet til 8.4 eller nyere før det.

Domeneshop gir PHP 256 MB minne per forespørsel. Det holder god margin: med ti års data på én landingsplass bruker en lagring rundt 110 MB.

---

## Øvelse: legg tilbake en kopi

Øvelsen viser at en kopi faktisk kan legges tilbake, uten å røre portalen som er i bruk. Du lager et eget øvingsmiljø med en egen database, legger kopien inn der, og logger inn.

Øvingsmiljøet sender ingen e-post og ingen kopi ut, selv om dataene er ekte.

Du trenger opplastingspakken for versjonen som kjører. Mappen `verktoy` i pakken har det du trenger.

### 1. Lag en øvingsdatabase

1. I kontrollpanelet: **Mine domener** → **eitlandgruppen.no** → fanen **Webhotell** → **Databaser**.
2. Lag en ny database. Skriv ned navnet, brukernavnet og passordet et trygt sted, ikke i e-post eller chat.

### 2. Last opp programmet en gang til

1. **Først på PC-en:** gå inn i mappen `opplasting` i pakken. Høyreklikk `lpp-app` → **Gi nytt navn** → skriv `lpp-app-ovelse`. Gjør dette før du laster opp, så du aldri skriver over portalen i drift.
2. I WinSCP, høyre side: stå i hjemmemappen, der du ser `www` og `lpp-app`.
3. Dra mappen `lpp-app-ovelse` fra venstre side over. Den skal ligge ved siden av `lpp-app`.
4. Gi mappen på PC-en navnet `lpp-app` igjen.

### 3. Lag config.php for øvingsmiljøet

1. Gå inn i `lpp-app-ovelse`. Lag `config.php` fra `config.example.php` som i `OPPLASTING.md`, trinn 6.
2. Fyll inn **øvingsdatabasen**: `db_dsn` (databasenavnet står to steder), `db_user` og `db_pass`.
3. Sett `'base_path' => '/ovelse'` og `'base_url' => 'https://eitlandgruppen.no/ovelse'`.
4. Sett `'ovelse' => true`. Da sendes ingen e-post fra øvingsmiljøet.
5. Sett `'oppsett_nokkel'` til en ny nøkkel, minst 20 tegn.
6. Lagre med `Ctrl + S`.

### 4. Legg kopien i øvingsmiljøet

1. Last ned en kopi fra `lpp-app/data/sikkerhetskopi` til PC-en, for eksempel den nyeste `-daglig.json`.
2. Lag mappen `lpp-app-ovelse/data/sikkerhetskopi`, og last kopien opp dit.
3. Last også ned mappen `lpp-app/data/nokler`, og last den opp til `lpp-app-ovelse/data/nokler`. Uten den kan navnet i anonyme meldinger ikke leses.

### 5. Legg tilbake kopien

1. Dra mappen `verktoy/ovelse` fra pakken inn i `www` på høyre side. Den peker til `lpp-app-ovelse`, ikke til portalen i drift.
2. Åpne `https://eitlandgruppen.no/ovelse/gjenopprett.php`.
3. Skriv nøkkelen fra trinn 3, velg kopien, og skriv `GJENOPPRETT`.
4. Trykk **Legg tilbake kopien**. Siden viser hvor mange rader hver tabell fikk.

### 6. Kontroller

1. Åpne `https://eitlandgruppen.no/ovelse/` og logg inn med din vanlige e-post, passord og tofaktor.
2. Sjekk:
   - Landingsplassene finnes, og SMS åpner seg.
   - Den nyeste saken er fra dagen kopien ble tatt.
   - Dokumentasjonen og samsvarsovervåkingen er der.
   - Under **Sikkerhetskopi og lagring**: **Sjekk loggen** sier at loggen er hel.
3. Skriv ned dato, hvilken kopi du brukte, og om alt stemte. Det er beviset på at øvelsen er gjort.

### 7. Rydd opp

1. Slett mappen `www/ovelse`.
2. Slett mappen `lpp-app-ovelse`.
3. Slett øvingsdatabasen i kontrollpanelet.

Øvingsmiljøet har ekte data. Ikke la det stå.

---

## Kunder med egen database (1.26.0)

Hver kunde har egen adresse, egen database og egen datamappe. Alle bruker samme kode. Oppsettet står i `lpp-app/kunder/<kode>.php` (se `kunder/LES-MEG.md`).

- **Drift av kunder** finnes bare i testmiljøet (eitlandgruppen.no/intern) og bare for Driftsadministrator. Kortet viser versjon, siste sikkerhetskopi og feil per kunde. Kundenes saker, dokumenter og brukere vises ikke.
- **Oppdater alle kunder** kjører oppdateringene som mangler, kunde for kunde, med kopi først.
- **Ta kopi av alle kunder** tar en full kopi for hver kunde, i kundens egen mappe `sikkerhetskopi`.
- Kommandolinjen: `php cli/alle-kunder.php migrer.php` eller `sikkerhetskopi.php`. For én kunde: `--kunde=<kode>`. For testmiljøet når det finnes kunder: sett `LPP_FELLES=1` foran kommandoen.
- **Legge tilbake en kopi hos én kunde:** som under, men legg `oppsett_nokkel` i kundens fil `kunder/<kode>.php` og åpne `gjenopprett.php` på kundens adresse. Bare den kundens database berøres.
- **Kopi utenfor webhotellet** lages per kunde, med kundens egen nøkkel. Driftsadministrator logger inn på kundens adresse og setter den opp under **Sikkerhetskopi og lagring**. Da kan én kunde få sin kopi utlevert uten at de andre berøres.
- **Ny kunde:** følg `NY-KUNDE.md` (fra 1.116.0: egen driftsinstallasjon, Driftsadministrator oppretter kunden og første Top-administrator).

---

## Når det gjelder: legg tilbake en kopi i drift

### Dataene er feil, men webhotellet virker

1. Sett en ny `oppsett_nokkel` i `lpp-app/config.php`, minst 20 tegn.
2. Dra `verktoy/gjenopprett.php` fra pakken inn i `www/intern`.
3. Åpne `https://eitlandgruppen.no/intern/gjenopprett.php`. Velg kopien, skriv nøkkelen og `GJENOPPRETT`, og trykk **Legg tilbake kopien**.
4. Siden tar først en kopi av databasen slik den er nå. Den kan legges tilbake på samme måte med en ny nøkkel, hvis du valgte feil kopi.
5. **Slett `gjenopprett.php`** fra `www/intern`, og tøm `oppsett_nokkel` i `config.php`.
6. Kontroller som i øvelsen, trinn 6.

Mens kopien legges tilbake, ser brukerne «Portalen oppdateres». Det de holdt på med, sendes når portalen er tilbake. Alt som ble registrert etter at kopien ble tatt, er borte etterpå. Journalen og loggen beholder alle linjer.

### Webhotellet er borte

1. Installer på nytt etter `OPPLASTING.md`, trinn 1 til 6. Hopp over trinn 7 (oppsett.php).
2. Den som drifter, pakker opp den nyeste kopien fra e-posten med kopinøkkelen (se `KOPI-UTENFOR.md`). Den har databasen, filene og nøklene.
3. Last opp databasefilen (`LPP-….json`) til `lpp-app/data/sikkerhetskopi`, filene til `lpp-app/data/filer` og nøklene til `lpp-app/data/nokler`.
4. Gjør punkt 1 til 6 over. Siden lager tabellene først når databasen er tom.

Brukerne logger inn med sine vanlige passord og tofaktor, for kopien har dem med.

---

## Hvis noe ikke virker

| Du ser | Gjør dette |
|---|---|
| «Siden er sperret» på gjenopprett.php | Sett `oppsett_nokkel` i `config.php`, minst 20 tegn. Vent ett minutt |
| «Denne nøkkelen er allerede brukt» | Sett en ny nøkkel. Hver nøkkel virker én gang |
| «Fant ingen full kopi» | Kopien ligger ikke i `data/sikkerhetskopi` i riktig `lpp-app`-mappe |
| «Kopien er ikke hel» eller «Syntax error» | Kopien er skadet eller ble ikke lastet helt opp. Ingenting er endret. Last opp på nytt, eller velg en annen kopi |
| Kortet for kopi utenfor er rødt | Les feilen på kortet. Du får også en e-post om feilen |
| Sjekk loggen sier at loggen er brutt | Ikke endre noe. Ta en kopi hjem, og si fra med en gang |
