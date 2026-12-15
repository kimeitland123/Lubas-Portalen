# Ny kunde i drift (fra 1.116.0)

Denne veiledningen setter opp LuBaS for en ny kunde, for eksempel kunde 1. Kunden får egen adresse, egen database og egen datamappe.
Kundene ligger i en egen driftsinstallasjon, adskilt fra testmiljøet på eitlandgruppen.no/intern.

Skriv aldri passord, nøkler eller innloggingsdata i e-post, chat, dokumenter eller versjonskontroll. De skal bare inn i kontrollpanelet, i WinSCP og i filene på serveren.

---

## Slik henger det sammen

| Del | Testmiljøet | Drift (kundene) |
| --- | --- | --- |
| Adresse | eitlandgruppen.no/intern | én adresse per kunde, for eksempel `k1.eitlandgruppen.no` |
| Offentlig mappe | `www/intern` | `www/drift` |
| Kode (ikke offentlig) | `lpp-app` | `lpp-app-drift` |
| Database | testdatabasen | én database per kunde |
| Datamappe | `lpp-app/data` | `lpp-app-drift/data-kunder/<kode>` per kunde |
| Oppsett | `lpp-app/config.php` | `lpp-app-drift/config.php` (felles, uten database) og `lpp-app-drift/kunder/<kode>.php` (per kunde) |

- **En ny versjon går først til testmiljøet.** Når den er klarert, lastes samme versjon opp til drift. Kundene får aldri en versjon som ikke er testet.
- **Driftsinstallasjonen åpner bare kundenes adresser.** Alle andre adresser, også eitlandgruppen.no/drift, får «Siden finnes ikke».
- **Portalen stopper** hvis to kunder har samme database, samme datamappe eller samme adresse.
- **Driftsadministrator** (EitlandGruppen) har en egen konto i hver kundes database, med eget passord og egen tofaktor. Kontoen ser ikke innholdet i SMS.

---

## Før du starter

Du trenger:

1. Driftspakken for versjonen som er klarert, laget med `bygg/driftspakke.sh`. Mappene heter `lpp-app-drift`, `drift` og `verktoy`.
2. Kortnavnet til kunden, for eksempel `kunde1`. Små bokstaver, tall og bindestrek, 3–40 tegn. Bruk et nøytralt navn, ikke kundens fulle navn. Adressene står i offentlige sertifikatlogger.
3. Adressen, for eksempel `k1.eitlandgruppen.no`. Ikke bruk `lubas.eitlandgruppen.no`. Den sender videre til testmiljøet.
4. Avtalen og databehandleravtalen med kunden, med dato. Kunden er behandlingsansvarlig. EitlandGruppen er databehandler.
5. Kundens bestilling av landingsplassen: navn, profil (Militær, EASA eller BSL, eller Militær + BSL) og hvem hos kunden som bestilte.
6. Navn og e-post til kundens første Top-administrator.

---

## Trinn 1: Lag databasen (kontrollpanelet)

1. Logg inn i Domeneshops kontrollpanel. Gå til **Webhotell → Databaser**.
2. Lag en ny MySQL-database for kunden. Bruk et navn med kortnavnet.
3. Skriv ned databaseserver og databasenavn. Passordet skrives bare inn i kundefilen i trinn 5.
4. Sjekk at webhotellet ditt har plass til én database til. Hver kunde trenger sin egen.

## Trinn 2: Legg til adressen (kontrollpanelet)

1. Legg til underdomenet, for eksempel `k1.eitlandgruppen.no`.
2. La det peke til mappen `www/drift` på webhotellet.
3. Slå på HTTPS (sertifikat) for adressen. Vent til sertifikatet er på plass før trinn 6.

## Trinn 3: Last opp driftspakken (WinSCP)

Bare første gang. Neste kunde bruker samme opplasting.

1. Koble til med WinSCP som i `OPPLASTING.md`. Vis skjulte filer med `Ctrl + Alt + H`.
2. Dra mappen `lpp-app-drift` til hjemmemappen, ved siden av `www` og `lpp-app`.
3. Dra mappen `drift` inn i `www`.
4. Ikke last opp `verktoy` nå.

Sjekk at du **ikke** har lagt noe i `lpp-app` eller `www/intern`. De hører til testmiljøet.

## Trinn 4: Lag det felles oppsettet (bare første gang)

1. Gå inn i `lpp-app-drift`. Høyreklikk `config.example.php` → **Duplicate** → kall kopien `config.php`.
2. Høyreklikk `config.php` → **Edit**.
3. La `db_dsn`, `db_user`, `db_pass` og `felles_verter` stå tomme. Driftsinstallasjonen har ingen felles database og ingen felles adresse.
4. Fyll inn e-post (SMTP) som i `EPOST-OPPSETT.md`. Uten e-post får nye brukere midlertidig passord på skjermen, og ny e-post for en annen bruker kan bare endres av Driftsadministrator.
5. Lagre med `Ctrl + S`.

## Trinn 5: Lag kundefilen

1. Gå inn i `lpp-app-drift/kunder`. Høyreklikk `eksempel-kunde.txt` → **Duplicate** → kall kopien `<kode>.php`, for eksempel `kunde1.php`.
2. Høyreklikk filen → **Edit**, og fyll inn:
   - `verter`: adressen fra trinn 2, for eksempel `['k1.eitlandgruppen.no']`.
   - `db_dsn`: databaseserveren og databasenavnet fra trinn 1.
   - `db_user` og `db_pass`: fra kontrollpanelet. Skriv dem bare her.
   - `data_dir`: bytt `fjellbu` med kortnavnet, for eksempel `__DIR__ . '/../data-kunder/kunde1'`.
   - `totp_issuer`: for eksempel `'LuBaS K1'`. Brukeren ser dette i autentiseringsappen.
   - `oppsett_nokkel`: en ny nøkkel med minst 20 tegn, for eksempel fire tilfeldige ord. Den brukes én gang i trinn 6.
3. Lagre med `Ctrl + S`.

## Trinn 6: Opprett tabellene og Driftsadministrator

**Med nettleseren (uten skall):**

1. Åpne `https://<adressen>/oppsett.php`, for eksempel `https://k1.eitlandgruppen.no/oppsett.php`.
2. Skriv oppsettnøkkelen, din e-post og ditt navn. Trykk **Opprett tabeller og Driftsadministrator**.
3. Siden viser et midlertidig passord én gang. Bruk det med en gang i trinn 7.
4. Siden sperrer seg selv. Slett `oppsett.php` fra `www/drift` hvis ingen flere kunder skal settes opp nå.
5. Sett `oppsett_nokkel` til `''` i kundefilen og lagre.

**Med skall (SSH):**

```
cd ~/lpp-app-drift
php cli/installer.php --kunde=kunde1
php cli/opprett-master-admin.php --kunde=kunde1 <din e-post> "<ditt navn>"
```

## Trinn 7: Logg inn som Driftsadministrator

1. Åpne `https://<adressen>/`. Logg inn med e-posten og det midlertidige passordet.
2. Velg nytt passord og sett opp tofaktor i autentiseringsappen. Koden står under navnet fra `totp_issuer`.
3. Gå til **Sikkerhetskopi og lagring** og trykk **Ta sikkerhetskopi nå**. Sjekk at kopien vises.

## Trinn 8: Registrer kunden

Databasen har allerede kunden «Kunde 1» (fra migrasjon 5).

1. Gå til **Landingsplassregisteret**. Under **Kunder**, åpne «Kunde 1».
2. Skriv kundens navn, organisasjonsnummer, kontaktperson og henvisning til avtalen og databehandleravtalen.
3. Er kunden militær: kryss av, og skriv dato og henvisning til kundens skriftlige bekreftelse på at den selv vurderer skjerming.
4. Trykk **Lagre kunde**.

## Trinn 9: Opprett landingsplassen

1. Trykk **Ny landingsplass** i landingsplassregisteret.
2. Fyll inn navn, ICAO-kode og profil: Militær landingsplass, EASA-sertifisert, Nasjonal godkjenning (BSL), eller Militær + BSL. BSL og EASA kan ikke kombineres.
3. Velg kunden. Skriv hvem hos kunden som bestilte, og henvis til bestillingen.
4. Trykk **Opprett landingsplass**. Gjenta for hver plass kunden har bestilt.

Profilen styrer roller, kontroller, farer, myndighet og rapporter. Den kan endres senere bare med ny bestilling fra kunden.

## Trinn 10: Opprett kundens Top-administrator

1. Gå til **Brukere og organisasjon** og trykk **Ny bruker**.
2. Skriv navn og e-post. Velg tilgangsnivået **Top-administrator** og kunden.
3. Skriv henvisning til avtalen eller bestillingen som utpeker personen.
4. Trykk **Opprett bruker**. Med e-post på serveren får personen en invitasjon. Uten e-post vises et midlertidig passord én gang. Gi det til personen på telefon eller ansikt til ansikt, aldri på e-post eller chat.

Driftsadministrator er ferdig her. Top-administrator gjør resten:

- oppretter kundens brukere,
- gir funksjonen Administrator på hver plass (minst én per plass),
- registrerer regelverksrollene (Safety Manager, Landingsplassjef, Accountable Manager og de andre) med fra-dato og henvisning.

Administrator på plassen setter deretter opp avdelinger, stedfortredere, moduler og innstillingene for SMS.

## Trinn 11: Kontroller før kunden tar portalen i bruk

- [ ] `https://<adressen>/` viser innloggingen. `https://eitlandgruppen.no/drift/` viser «Siden finnes ikke».
- [ ] Testmiljøet på eitlandgruppen.no/intern virker som før.
- [ ] Driftsadministrator ser plassen i registeret, men ikke innholdet i SMS.
- [ ] Top-administrator kan logge inn, ser bare **Brukere og organisasjon**, **Veiledning** og **Meld feil eller forslag**, og ser ikke innholdet i SMS.
- [ ] Første Administrator og Safety Manager på plassen kan logge inn og ser plassens SMS.
- [ ] Det finnes en sikkerhetskopi fra i dag under **Sikkerhetskopi og lagring**.
- [ ] Kopi utenfor webhotellet er satt opp for kunden (se `DRIFT.md`, «Kunder med egen database»).
- [ ] `oppsett_nokkel` er tom i kundefilen, og `oppsett.php` er slettet fra `www/drift` hvis ingen flere kunder skal inn.

---

## Ny versjon i drift

1. Last opp versjonen til testmiljøet først (`OPPLASTING.md`), og test den der.
2. Når versjonen er klarert: lag driftspakken for samme versjon med `bygg/driftspakke.sh`.
3. Last opp `lpp-app-drift` og `drift` over de gamle mappene. `config.php`, `kunder/<kode>.php` og `data-kunder` er ikke med i pakken og blir stående.
4. Hver kunde oppdateres av seg selv ved første innlogging, med sikkerhetskopi først. Med skall kan du gjøre det med en gang: `php cli/alle-kunder.php migrer.php` i `lpp-app-drift`.

Siden **Drift av kunder** finnes bare i en installasjon med felles adresse. Driftsinstallasjonen har ingen, så her brukes innlogging per kunde eller kommandolinjen.

## Neste kunde

Gjenta trinn 1, 2 og 5–11. Trinn 3 og 4 gjøres bare én gang. Legg `oppsett.php` tilbake i `www/drift` fra pakken hvis du slettet den.

## Kunde som krever egen server

En kunde kan kreve sitt eget webhotell, for eksempel en militær kunde. Bruk da den vanlige opplastingspakken på kundens webhotell, med kundens database i `config.php` og ingen filer i `kunder/`. Koden er den samme.
