# Slik legger du LuBaS-portalen ut på eitlandgruppen.no

> **Ren restart?** Bruk `LES-MEG-FØRST-RESTART.md`. Portalen ligger på `eitlandgruppen.no/intern`, og `lubas.eitlandgruppen.no` sender videre dit. `heli.eitlandgruppen.no` er tatt bort.

Veiledningen gjelder nettversjonen av LuBaS-portalen på et webhotell hos Domeneshop. Portalen havner på `https://eitlandgruppen.no/intern/`.

Du trenger ikke kunne programmering. Følg trinnene i rekkefølge. Det tar omtrent en time første gang.

---

## Før du starter

Du trenger dette:

1. **Opplastingspakken** `opplasting.zip`. Pakk den ut på PC-en: høyreklikk → **Pakk ut alle …** → **Pakk ut**. Du får en mappe `opplasting` med to mapper: `lpp-app` og `intern`.
2. **FTP-brukernavnet og passordet** til webhotellet. De står i kontrollpanelet hos Domeneshop: **Mine domener** → **eitlandgruppen.no** → fanen **Webhotell**.
3. **Passordet til databasen.** Det står også i kontrollpanelet, under databasen.
4. **Telefonen din** med en autentiseringsapp, for eksempel Microsoft Authenticator eller Google Authenticator.

Skriv aldri passordene inn i en e-post, en chat eller et dokument. De skal bare inn i kontrollpanelet, i WinSCP og i én fil på serveren (trinn 6).

---

## Trinn 1: Sjekk at nettstedet har HTTPS

HTTPS betyr at forbindelsen mellom nettleseren og serveren er kryptert. Du ser det som en hengelås foran adressen. Portalen nekter å kjøre uten.

1. Åpne `https://eitlandgruppen.no` i nettleseren.
2. Ser du en hengelås foran adressen og ingen advarsel, er alt i orden. Gå til trinn 2.
3. Får du en advarsel om usikker tilkobling, slår du på gratis HTTPS hos Domeneshop:
   **Mine domener** → klikk **eitlandgruppen.no** → fanen **Webhotell** → **Vis/endre** ved **HTTPS** → velg **Let's Encrypt** → **Endre**.
   Vent 20 minutter og prøv igjen.

## Trinn 2: Sjekk PHP-versjonen

Portalen bruker PHP 8.3. Den er testet på 8.3, 8.4 og 8.5. Når Domeneshop tilbyr 8.4, bytter du etter `DRIFT.md`. I kontrollpanelet: **Mine domener** → **eitlandgruppen.no** → fanen **Webhotell** → **Vis/endre** på linjen PHP. Velg 8.3 og klikk **Oppdater**. Det kan ta 20 minutter før byttet virker.

## Trinn 3: Installer WinSCP

Bruk WinSCP i stedet for Filutforskeren. Filutforskeren bruker vanlig FTP, som sender passordet ditt ukryptert over nettet. WinSCP bruker SFTP, som er kryptert.

1. Gå til `https://winscp.net` og velg **Download**.
2. Kjør installasjonsfilen. Velg standardvalgene. Når den spør om grensesnitt, velg **Commander** (to vinduer ved siden av hverandre).

## Trinn 4: Koble til webhotellet

1. Start WinSCP. Vinduet **Login** åpnes.
2. Fyll ut:
   - **File protocol:** `SFTP`
   - **Host name:** `sftp.domeneshop.no`
   - **Port number:** `22`
   - **User name:** FTP-brukernavnet ditt
   - **Password:** FTP-passordet ditt
3. Trykk **Save** hvis du vil lagre tilkoblingen. Ikke kryss av for å lagre passordet.
4. Trykk **Login**.
5. Får du ikke logget inn, kan det være at SFTP ikke er slått på for webhotellet. Spør Domeneshop om SFTP-tilgang.
6. Første gang spør WinSCP om du stoler på serveren («Continue connecting to an unknown server …»). Domeneshop oppgir serverens fingeravtrykk i sin hjelpeside «Hvordan logger jeg inn i Unix shell?». Stemmer det, trykker du **Accept**.

Nå ser du PC-en din til venstre og webhotellet til høyre. På høyre side ser du blant annet mappen `www`. Det er den offentlige mappen: alt som ligger der, kan nås fra nettet.

> Ser du ingen `www`-mappe, men bare filene til nettstedet direkte? Da er webhotellet satt opp på den gamle måten. Stopp her og spør Domeneshop om å få en `www`-mappe. Portalen trenger en mappe som ikke er offentlig.

**Vis skjulte filer:** Trykk `Ctrl + Alt + H` i WinSCP. Da ser du filene som begynner med punktum, som `.htaccess`. De må være med.

## Trinn 5: Last opp filene

1. **Venstre side:** gå til mappen `opplasting` du pakket ut.
2. **Høyre side:** stå i hjemmemappen, der du ser `www`.
3. Dra mappen **`lpp-app`** fra venstre til høyre. Den skal ligge **ved siden av** `www`, ikke inni.
4. Dobbeltklikk `www` på høyre side.
5. Dra mappen **`intern`** fra venstre inn i `www`.
6. Trykk **OK** når WinSCP spør om å laste opp.

Slik skal det se ut på høyre side:

```
(hjemmemappen)
├── lpp-app        ← programmet, ikke offentlig
└── www
    └── intern     ← det nettleseren ser: index.php, api.php, oppsett.php, .htaccess, robots.txt
```

## Trinn 6: Lag innstillingsfilen config.php

Innstillingsfilen har passordet til databasen. Den skal bare finnes på serveren, i `lpp-app`.

1. På høyre side, gå inn i `lpp-app`.
2. Klikk én gang på `config.example.php` og trykk `Shift + F5` (**Duplicate**). Skriv `config.php` som nytt navn og trykk **OK**.
3. Høyreklikk `config.php` → **Edit**. Filen åpnes i WinSCP sin egen tekstbehandler.
4. Fyll inn tre ting, mellom de enkle anførselstegnene:
   - `'db_user' => '…'` : brukernavnet til databasen, slik det står i kontrollpanelet.
   - `'db_pass' => '…'` : passordet til databasen.
   - `'oppsett_nokkel' => '…'` : en engangsnøkkel du finner på selv. Minst 20 tegn, for eksempel fire tilfeldige ord med bindestrek. Du trenger den i trinn 7.
5. Databaseserveren (`eitlandgruppmm02.mysql.domeneshop.no`) og databasenavnet (`eitlandgruppmm02`) står ferdig utfylt. Ikke endre noe annet.
6. Lagre med `Ctrl + S` og lukk vinduet.

## Trinn 7: Opprett databasen og din egen konto

1. Åpne `https://eitlandgruppen.no/intern/oppsett.php` i nettleseren.
2. Fyll ut:
   - **Oppsettnøkkel:** nøkkelen fra trinn 6.
   - **Din e-post:** blir innloggingen din.
   - **Navnet ditt.**
3. Trykk **Opprett tabeller og Driftsadministrator**.
4. Siden viser et **midlertidig passord**. Det vises bare denne ene gangen. Skriv det ned eller kopier det.

Siden sperrer seg selv etter at den er brukt.

## Trinn 8: Rydd opp

1. I WinSCP: gå til `www/intern`. Høyreklikk `oppsett.php` → **Delete** → **OK**.
2. Gå til `lpp-app`. Høyreklikk `config.php` → **Edit**. Sett `'oppsett_nokkel' => ''` (tomt). Lagre med `Ctrl + S`.

## Trinn 9: Logg inn første gang

1. Åpne `https://eitlandgruppen.no/intern/`.
2. Skriv e-posten din og det midlertidige passordet. Trykk **Logg inn**.
3. **Sett opp tofaktor:** åpne autentiseringsappen på telefonen, velg å legge til en konto, og skann QR-koden på skjermen. Skriv inn den sekssifrede koden fra appen og trykk **Bekreft kode**.
4. **Lag ditt eget passord:** minst 12 tegn. En setning med flere ord er både sikker og lett å huske.

Nå er du inne som Driftsadministrator.

## Trinn 10: Lag en reserve-Driftsadministrator

Glemmer den eneste Driftsadministrator passordet, eller mister telefonen, kan ingen andre slippe deg inn. Lag derfor en Driftsadministrator til med en annen e-postadresse:

**Driftsadministrator** → **Generelt** → **Brukere** → **Ny bruker** → velg tilgangen **Driftsadministrator** → **Opprett bruker**.

Oppbevar innloggingen etter rutinen dere har for passord.

## Trinn 11: Legg inn landingsplasser og brukere

1. **Driftsadministrator** → **Generelt** → **Landingsplassregister** → **Legg til landingsplass**.
2. Kryss av for **Militær landingsplass**, **EASA-sertifisert** eller begge. For EASA fyller du ut sertifikatnummer og kodetall.
3. Opprett Safety Manager for landingsplassen. Safety Manager lager resten av brukerne.

Hver ny bruker får et midlertidig passord som vises én gang. Gi det til brukeren på en sikker måte, ikke i samme e-post som adressen til portalen.

---

## Sikkerhetskopi

- **Automatisk:** Serveren tar en full kopi av databasen første gang noen logger inn hver dag. De 30 siste beholdes, i `lpp-app/data/sikkerhetskopi`. Andre kopier slettes etter 90 dager, men de tre nyeste beholdes alltid.
- **Legg tilbake en kopi, og øv på det hvert halvår:** se `DRIFT.md`.
- **Med knappen:** **Driftsadministrator** → **Sikkerhetskopi og lagring** → **Ta sikkerhetskopi nå**.
- **Ta en kopi hjem jevnlig,** for eksempel hver måned: i WinSCP, dra `lpp-app/data/sikkerhetskopi` og `lpp-app/data/filer` over til en kryptert mappe på PC-en. Kopiene inneholder alt som er registrert, og skal behandles like varsomt som portalen.
- **Nattlig kopi med cron (valgfritt):** Har webhotellet skall (Web Standard eller større), kan Domeneshop-skallet kjøre `php ~/lpp-app/cli/sikkerhetskopi.php` hver natt. Den tar også med de opplastede filene. Spør Domeneshop hvordan du setter opp en cron-jobb hvis du vil ha dette. Portalen virker uten.

## Når det kommer en ny versjon

Hver ny versjon kommer som en egen oppdateringspakke, for eksempel `LuBaS-1.1.0-oppdatering.zip`. Den har tre deler:

- `ny`: filene som lastes opp.
- `tilbake`: de samme filene fra forrige versjon. Det er veien tilbake.
- `OPPDATERING.md` med trinnene i riktig rekkefølge, og `ENDRINGER.md` med hva som er nytt.

Slik virker det:

1. **Oppdater:** Følg `OPPDATERING.md`. Rekkefølgen sørger for at portalen virker hele tiden. Portalen kan være i bruk.
2. **Databasen:** Første gang noen bruker portalen etter opplastingen, tar serveren en full sikkerhetskopi og legger deretter til det som er nytt i databasen. Feiler kopien, endres ingenting. Imens står det «Portalen oppdateres», og det brukeren holdt på med, sendes straks portalen er tilbake.
3. **Sjekk etterpå:** Versjonsnummeret nederst i menyen, og en ny fil som slutter på `for-oppdatering.json` i `lpp-app/data/sikkerhetskopi`.
4. **Veien tilbake:** Last opp filene i `tilbake` i samme rekkefølge. Databasen blir bare utvidet, aldri slettet i, så forrige versjon virker med den.

`config.php`, `oppsett.php`, `.htaccess` og mappen `data` er aldri med i en oppdateringspakke, og skal ikke røres. Ingen oppdatering sletter data.

## Hvis noe ikke virker

| Du ser | Det betyr | Gjør dette |
|---|---|---|
| «Oppsettet mangler: kopier config.example.php til config.php» | `config.php` finnes ikke i `lpp-app` | Gjør trinn 6 |
| «Databasen svarte ikke» på oppsettsiden | Feil brukernavn eller passord til databasen | Sjekk `db_user` og `db_pass` i `config.php` mot kontrollpanelet |
| «Portalen er ikke installert ennå» | `portal.html` eller `portal.csp` mangler i `lpp-app` | Last opp `lpp-app` på nytt |
| «Filen klient.json mangler i lpp-app» etter innlogging | `klient.json` er ikke lastet opp | Last opp `klient.json` til `lpp-app` |
| Feilmelding 500 eller en blank side | `lpp-app` ligger feil, eller PHP er for gammel | Sjekk at `lpp-app` ligger ved siden av `www`, og trinn 2 |
| Feilmelding 403 på `/intern/` | `.htaccess` stenger, eller `index.php` mangler | Sjekk at alle fem filene ligger i `www/intern` |
| Siden laster om og om igjen | Webhotellet melder ikke HTTPS videre som ventet | Kontakt den som har laget portalen |
| Innloggingen godtar ikke koden fra appen | Klokken på telefonen går feil | Slå på automatisk tid på telefonen |

## Hva som ligger hvor

| Mappe på webhotellet | Innhold | Offentlig? |
|---|---|---|
| `www/intern` | `index.php`, `api.php`, `.htaccess`, `robots.txt` | Ja, men bare disse filene kan åpnes |
| `lpp-app` | Programmet, sentralt innhold, `config.php` | Nei |
| `lpp-app/data` | Opplastede filer, økter og sikkerhetskopier | Nei |
| `lpp-app/video` | Opplæringsvideoene til veiledningene (`<kapittel>.mp4`). Valgfri | Nei |
| Databasen | Landingsplasser, brukere, SMS, logg | Nei, bare PHP på serveren kobler til |

Nettleseren får bare data fra landingsplassene brukeren har tilgang til. Det avgjøres i PHP på serveren. `/intern/` er merket slik at søkemotorer ikke skal vise den.
