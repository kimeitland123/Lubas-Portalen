# Testliste for første pilot

Dette er et kort utdrag. Den fullstendige sjekklisten ligger her: https://claude.ai/artifact/AuR1iGpLvfyU6NUN4patFz

Kryss av etter hvert. Skriv ned det som ikke virker, med plass, rolle og hva du trykket på. Bruk gjerne skjermbilder.

Lag disse før du starter: tre landingsplasser og en testbruker for hver rolle du vil prøve.

- **Alfa:** militær, plasstype Helikopterplass. Brukes til Heli-utgaven.
- **Bravo:** EASA, flyplass.
- **Charlie:** både militær og EASA.

## 1. Innlogging og adresser

- [ ] **Logg inn** på `eitlandgruppen.no` åpner portalen på `/intern/`.
- [ ] Tofaktor og eget passord virker første gang.
- [ ] `lubas.eitlandgruppen.no` og `heli.eitlandgruppen.no` sender deg videre.
- [ ] Du blir ikke logget ut når du bytter mellom portalen og appen.

## 2. Avdelinger og fagområder

- [ ] De faste avdelingene finnes: Landingsplassledelse, Operativ avdeling, Plasstjenesten, Brann og redning, Vakthold/Sikkerhet, Eiendom og drift, Elektro, Lufttrafikktjeneste, Flysikring, Teknisk avdeling og Drivstoff.
- [ ] Hver avdeling vises som én linje med leder, medlemmer, fagområder og hva som mangler.
- [ ] Legg til og ta ut et medlem rett på avdelingen.
- [ ] Flytt et fagområde til en annen avdeling, for eksempel Drivstoff til Elektro. En ny sak i det fagområdet går til Elektro.
- [ ] Det står «Fagområde», ikke «Område».
- [ ] Bremsesystem (RAG) vises på Alfa og Charlie, ikke på Bravo.
- [ ] Koble en kontroll til en avdeling. Avdelingen ser den på startsiden.

## 3. Hendelseskategori (ICAO)

- [ ] Meld en sak. Fagområdet gir et forslag til hendelseskategori.
- [ ] Endre kategorien og lagre.
- [ ] Kategorien er med i eksporten.

## 4. Roller per profil

- [ ] Alfa (militær): Safety Manager og landingsplassjef. Ingen LPOS, ingen ansvarlig leder og ingen leder for samsvarsovervåking.
- [ ] Bravo (EASA): Safety Manager, ansvarlig leder og leder for samsvarsovervåking.
- [ ] Tilgangsnivåene heter Ledelse og Bruker.
- [ ] Som Master Admin ser du rollene merket med regelverk.
- [ ] Leder plasstjeneste og Leder elektrotjeneste har plikter.

## 5. Brukeroppsett

- [ ] Lag en bruker. Det midlertidige passordet vises én gang, eller invitasjonen kommer på e-post.
- [ ] Gi brukeren en rolle på én plass. Brukeren ser bare den plassen.
- [ ] En bruker med lesetilgang kan ikke velges som leder eller stedfortreder.
- [ ] Deaktiver en bruker. Oppgavene vedkommende hadde, kan flyttes.

## 6. LuBaS APP (`eitlandgruppen.no/intern/app/`)

- [ ] Logg inn på telefonen og legg appen på hjemskjermen.
- [ ] Startsiden viser status og «Venter på deg». **Tilpass startsiden** lagres, også i portalen.
- [ ] **Meld fra** med bilde. Saken kommer i SMS med deg som rapportør.
- [ ] Skriv litt, lukk appen og åpne igjen. Utkastet er der.
- [ ] Slå på flymodus og send en melding. Slå av flymodus. Meldingen sendes én gang.
- [ ] Kalender og dokumenter åpner.

## 7. Heli-utgaven (`eitlandgruppen.no/intern/heli/`)

- [ ] Appen åpner på Alfa med merket «Heli».
- [ ] **Start vakten**. Vakten står i journalen i portalen. **Avslutt vakten**.
- [ ] **Sett status** til «I drift med restriksjoner» med årsak. Portalen viser samme status.
- [ ] Legg inn en sektor under **Mer** → **Sektorer**. Den vises i kompasset.
- [ ] **Registrer inspeksjon** med avvik. Avviket blir en sak.
- [ ] **Før flyging** viser status, sektorer, siste inspeksjon og vær, og at LuBaS ikke gir klarering.
- [ ] Slå på **Nattmodus**.

## 8. Data blir værende etter en oppdatering

Gjør dette når du har lagt inn litt data i punktene over.

- [ ] **Master Admin** → **Sikkerhetskopi og lagring** → **Ta sikkerhetskopi nå**. Kopien vises i listen.
- [ ] Last opp `lpp-app` fra pakken på nytt med WinSCP, uten `config.php` og mappen `data`. Det er det samme som skjer ved en oppdatering.
- [ ] Logg inn igjen. Plassene, brukerne, sakene, sektorene og journalen er der.
- [ ] Neste gang det kommer en oppdateringspakke: sjekk det samme etterpå, og at versjonsnummeret nederst i menyen er nytt.

## Når du er ferdig

Send listen tilbake med det som ikke virket. Ingen passord eller innloggingsdata i meldingen.
