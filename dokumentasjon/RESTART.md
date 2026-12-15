# Ren restart av LuBaS på eitlandgruppen.no

Denne veiledningen legger LuBaS inn på nytt fra bunnen. Alt gammelt tas bort: databasen tømmes, og de gamle mappene slettes. Etterpå ligger alt på `eitlandgruppen.no`: nettsiden, portalen, LuBaS APP og Heli-utgaven.

**Dette er eneste gang noe slettes.** Fra nå av kommer nye versjoner som oppdateringspakker. De legger bare til, og ingenting i den gamle versjonen blir borte.

Det tar rundt en time. Følg delene i rekkefølge.

---

## Før du starter

Du trenger:

1. **Pakken** `LuBaS-1.14.0-installasjon.zip`. Pakk den ut på PC-en: høyreklikk → **Pakk ut alle …** → **Pakk ut**. Du får mappen `opplasting` med tre mapper: `lpp-app`, `intern` og `nettside`.
2. **WinSCP**, koblet til webhotellet med SFTP (`sftp.domeneshop.no`, port 22). Se `LES-MEG-FØRST-OPPLASTING.md`, trinn 3 og 4, hvis du ikke har det.
3. **Passordet til databasen.** Det står i kontrollpanelet hos Domeneshop.
4. **Telefonen** med autentiseringsappen.

Skriv aldri passord i e-post, chat eller dokumenter. De skal bare inn i kontrollpanelet, i WinSCP og i `config.php` på serveren.

I WinSCP: trykk `Ctrl + Alt + H` så du ser skjulte filer, som `.htaccess`.

---

## Del 1: Adressene

Alt ligger under `eitlandgruppen.no`. «Logg inn» på nettsiden peker til `intern/`.

| Adresse | Åpner | Mappe på webhotellet |
|---|---|---|
| `https://eitlandgruppen.no` | Nettsiden | `www` |
| `https://eitlandgruppen.no/intern/` | Portalen | `www/intern` |
| `https://eitlandgruppen.no/intern/app/` | LuBaS APP | `www/intern/app` |
| `https://eitlandgruppen.no/intern/heli/` | LuBaS APP, Heli-utgaven først | (samme app) |

`lubas.eitlandgruppen.no` er en kort snarvei. Den sender brukeren videre til adressene over. `heli.eitlandgruppen.no` er tatt bort (12.12.2026). Bruk `eitlandgruppen.no/intern/heli/`.

1. I kontrollpanelet hos Domeneshop: **Mine domener** → **eitlandgruppen.no** → fanen **Webhotell**.
2. Sjekk at `lubas` peker til mappen `www/intern`. Står det noe annet, endrer du det og lagrer. Det kan ta 20 minutter.
3. Fjern `heli` hvis den står der. Står den fortsatt, svarer adressen bare «borte» (410).

Finner du ikke innstillingen, spør Domeneshop: «Jeg vil at lubas.eitlandgruppen.no skal peke til mappen www/intern, og at heli.eitlandgruppen.no fjernes.»

Innloggingen gjelder bare `eitlandgruppen.no/intern`. Derfor sender snarveiene alltid dit.

## Del 2: Ta en siste kopi hjem (valgfritt)

Vil du ha en kopi av det gamle, gjør du det nå. Etter del 3 og 4 er det borte.

1. I WinSCP, høyre side: gå til `lpp-app/data`.
2. Dra mappen `sikkerhetskopi` over til en kryptert mappe på PC-en.

## Del 3: Tøm den gamle databasen

Databasen heter `eitlandgruppmm02`. Du beholder selve databasen, brukeren og passordet. Bare tabellene slettes.

1. I kontrollpanelet: **Mine domener** → **eitlandgruppen.no** → fanen **Webhotell** → **Databaser**.
2. Klikk lenken til **phpMyAdmin** ved databasen `eitlandgruppmm02`. Logg inn med brukernavnet og passordet til databasen.
3. Klikk `eitlandgruppmm02` i listen til venstre. Du ser alle tabellene.
4. Nederst i listen: kryss av for **Merk alle** (Check all).
5. I nedtrekkslisten ved siden av: velg **Slett** (Drop).
6. phpMyAdmin viser en liste med `DROP TABLE …` og spør om du er sikker. Sjekk at det står `eitlandgruppmm02` øverst. Trykk **Ja**.
7. Står det «Ingen tabeller funnet i databasen», er databasen tom.

Får du en feil om fremmednøkler (foreign key), gjør du punkt 4 til 6 en gang til. Da går resten.

## Del 4: Slett de gamle mappene

Bare disse to mappene skal slettes. Resten av nettstedet `eitlandgruppen.no` i `www` skal stå.

1. **Høyre side:** stå i hjemmemappen, der du ser `www`.
2. Høyreklikk `lpp-app` → **Delete** → **OK**. Den gamle `config.php` og mappen `data` forsvinner også. Det er meningen.
3. Dobbeltklikk `www`. Høyreklikk `intern` → **Delete** → **OK**.
4. Sjekk at verken `lpp-app` eller `www/intern` finnes lenger.

## Del 5: Last opp den nye versjonen

1. **Venstre side:** gå til mappen `opplasting` du pakket ut.
2. **Høyre side:** stå i hjemmemappen, der du ser `www`.
3. Dra mappen **`lpp-app`** over. Den skal ligge **ved siden av** `www`, ikke inni.
4. Dobbeltklikk `www` på høyre side. Dra mappen **`intern`** inn i `www`.
5. **Nettsiden:** Gå inn i `nettside` på venstre side. Merk alt innholdet (`Ctrl + A`) og dra det inn i `www` på høyre side. Velg **Yes to All** når WinSCP spør om å overskrive. Mappen `intern` røres ikke, for den finnes ikke i `nettside`.

Slik skal det se ut:

```
(hjemmemappen)
├── lpp-app            ← programmet, ikke offentlig
└── www
    ├── index.html, img, film, artikler … (nettsiden)
    └── intern         ← portalen. lubas. og heli. peker hit
        ├── .htaccess
        ├── index.php, api.php, oppsett.php, robots.txt
        └── app        ← LuBaS APP
```

## Del 6: Lag config.php

1. Høyre side: gå inn i `lpp-app`.
2. Klikk én gang på `config.example.php` og trykk `Shift + F5`. Skriv `config.php` og trykk **OK**.
3. Høyreklikk `config.php` → **Edit**.
4. Fyll inn mellom de enkle anførselstegnene:
   - `'db_user' => '…'` : brukernavnet til databasen.
   - `'db_pass' => '…'` : passordet til databasen.
   - `'oppsett_nokkel' => '…'` : en engangsnøkkel du finner på selv. Minst 20 tegn, for eksempel fire tilfeldige ord med bindestrek.
5. Sjekk at disse står slik. De er ferdig utfylt:
   - `'base_path' => '/intern'`.
   - `'base_url' => 'https://eitlandgruppen.no/intern'`. Lenkene i invitasjonene går hit.
6. Vil du ha e-post med en gang, fyller du ut `smtp_…`. Du kan også gjøre det senere.
7. Lagre med `Ctrl + S` og lukk.

## Del 7: Opprett tabellene og din konto

1. Åpne `https://eitlandgruppen.no/intern/oppsett.php`.
2. Fyll ut oppsettnøkkelen fra del 6, e-posten din og navnet ditt.
3. Trykk **Opprett tabeller og Driftsadministrator**.
4. Siden viser et **midlertidig passord**, bare denne ene gangen. Skriv det ned.

## Del 8: Rydd opp

1. I WinSCP: gå til `www/intern`. Høyreklikk `oppsett.php` → **Delete** → **OK**.
2. Gå til `lpp-app`. Åpne `config.php` med **Edit**. Sett `'oppsett_nokkel' => ''` (tomt). Lagre.

## Del 9: Logg inn første gang

1. Åpne `https://eitlandgruppen.no` og trykk **Logg inn** øverst. Du kommer til `https://eitlandgruppen.no/intern/`.
2. Logg inn med e-posten og det midlertidige passordet.
3. **Tofaktor:** Slett først den gamle LuBaS-oppføringen i autentiseringsappen. Den virker ikke lenger. Skann så den nye QR-koden og skriv inn koden.
4. Lag ditt eget passord, minst 12 tegn.
5. Nederst i menyen står det **LuBaS 1.14.0 (testfase)**.

## Del 10: Sett opp portalen

1. **Reserve-Driftsadministrator:** **Driftsadministrator** → **Generelt** → **Brukere** → **Ny bruker** → tilgang **Driftsadministrator**. Bruk en annen e-postadresse.
2. **Faste avdelinger:** Under **Sentralt oppsett** → **Avdelinger** ligger Landingsplassledelse, Operativ avdeling, Plasstjenesten, Brann og redning, Vakthold/Sikkerhet, Eiendom og drift, Elektro, Lufttrafikktjeneste, Flysikring, Teknisk avdeling og Drivstoff. Endre dem nå hvis du vil. Nye plasser får dem når SMS tas i bruk.
3. **Landingsplasser:** **Generelt** → **Landingsplassregister** → **Legg til landingsplass**. Kryss av for Militær, EASA eller BSL.
4. **Helikopterplass:** Velg plasstype **Helikopterplass**. Da får plassen Heli-utgaven i appen. EASA-plasser er alltid flyplasser.
5. Opprett Safety Manager for hver plass. Safety Manager lager resten av brukerne.

## Del 11: LuBaS APP på telefonen

| Hvem | Adresse |
|---|---|
| Alle | `https://eitlandgruppen.no/intern/app/` |
| Helikopterplass | `https://eitlandgruppen.no/intern/heli/` |

Snarveien `lubas.eitlandgruppen.no` virker også. Åpner du Heli-adressen én gang, husker appen på telefonen det.

1. Åpne adressen på telefonen og logg inn. Første innlogging, tofaktor og nytt passord gjøres i portalen.
2. **iPhone (Safari):** Del → **Legg til på Hjem-skjerm**.
3. **Android (Chrome):** meny → **Legg til på startskjermen**.

På en helikopterplass har appen statuskort, **Start vakten**, daglig inspeksjon, lys før mørke, sektorer, **Før flyging** og nattmodus. Sektorene legges inn av ledelsen under **Mer** → **Sektorer**.

## Del 12: Planlagte oppgaver (cron)

Krever at webhotellet har skall (Web Standard eller større). Spør Domeneshop hvis du ikke finner det.

| Når | Kommando | Hva |
|---|---|---|
| Hver natt, kl. 02:00 | `php ~/lpp-app/cli/sikkerhetskopi.php` | Full kopi av databasen og filene |
| Hver dag, kl. 16:00 | `php ~/lpp-app/cli/fristvarsel.php` | Daglige varsler på e-post (frister, kompetanse, godkjenning og mer). Krever e-post (del 6) |

Uten cron virker portalen. Den tar en kopi første gang noen logger inn hver dag. Fra 1.28.0 sendes også de daglige varslene første gang noen åpner portalen etter kl. 07, når e-post er satt opp.

## Sjekkliste

- [ ] `https://eitlandgruppen.no` viser nettsiden, og **Logg inn** åpner portalen med hengelås.
- [ ] `https://eitlandgruppen.no/intern/heli/` åpner appen.
- [ ] `https://lubas.eitlandgruppen.no` sender deg til portalen. `https://heli.eitlandgruppen.no` virker ikke (tatt bort 12.12.2026).
- [ ] `https://eitlandgruppen.no/intern/oppsett.php` gir en feilside (oppsett.php er slettet).
- [ ] Nederst i menyen står **LuBaS 1.14.0 (testfase)**.
- [ ] I `lpp-app/data/sikkerhetskopi` finnes en kopi fra i dag etter første innlogging.
- [ ] Reserve-Driftsadministrator er laget.

## Hvis noe ikke virker

| Du ser | Gjør dette |
|---|---|
| Feil om databasen på oppsettsiden | Sjekk `db_user` og `db_pass` i `config.php` |
| «Det finnes allerede brukere» på oppsettsiden | Databasen er ikke tom. Gjør del 3 på nytt |
| «Feil oppsettnøkkel» eller «Oppsettet er sperret» | Sjekk nøkkelen i `config.php`. Vent ett minutt etter at du lagret `config.php`, og prøv igjen |
| Feil 403 på `/intern/` | `.htaccess` eller `index.php` mangler i `www/intern`. Se del 5 |
| `lubas.` eller `heli.` virker ikke | Underdomenet peker ikke til `www/intern`. Se del 1 |
| Du blir logget ut hele tiden | `base_path` i `config.php` er ikke `/intern`. Se del 6 |
| Feil 500 eller blank side | `lpp-app` ligger ikke ved siden av `www`, eller PHP er ikke 8.3 |
| Koden fra autentiseringsappen godtas ikke | Bruk den nye oppføringen, ikke den gamle. Slå på automatisk tid på telefonen |

---

## Fra nå av: nye versjoner

Neste versjon kommer som `LuBaS-x.y.z-oppdatering.zip` med `OPPDATERING.md`. Den legger bare til. Databasen utvides, aldri tømmes, og ingenting i gammel versjon blir borte. `config.php`, `.htaccess` og mappen `data` røres ikke.
