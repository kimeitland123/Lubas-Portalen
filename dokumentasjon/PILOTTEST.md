# Testliste for første pilot (LuBaS 1.107.0)

Kryss av etter hvert. Skriv ned det som ikke virker, med plass, rolle og hva du trykket på. Bruk gjerne skjermbilder. Ingen passord eller innloggingsdata i det du sender.

Gjør oppdateringen etter `OPPDATERING.md` først. Nederst i menyen skal det stå **LuBaS 1.107.0 (testfase)**.

## Før du starter

Lag to kunder, fem landingsplasser og en testbruker for hver rolle du vil prøve.

- **Kunde 1:** Alfa, Bravo, Charlie og Delta.
- **Kunde 2:** Echo. Brukes til å sjekke at ingenting går på tvers av kunder.

| Plass | Profil | Brukes til |
|---|---|---|
| Alfa | Militær landingsplass, helikopterplass | Heli-utgaven og forskriften |
| Bravo | EASA-sertifisert flyplass | EASA-modulene |
| Charlie | Militær og EASA | Begge regelverk på én plass |
| Delta | Nasjonal godkjenning (BSL), med lufttrafikktjeneste og luftrutetrafikk i plassprofilen | BSL-modulene |
| Echo | Hvilken som helst, hos kunde 2 | Skille mellom kunder |

BSL slås på med **Slå på BSL** hos Master Admin før du lager Delta.

## 1. Innlogging og adresser

- [ ] **Logg inn** på `eitlandgruppen.no/intern/` med e-post, passord og tofaktor.
- [ ] En ny bruker får invitasjon på e-post. Lenken virker i 48 timer og bare én gang.
- [ ] Fem feil passord på rad gir ventetid, ikke full låsing.
- [ ] `lubas.eitlandgruppen.no` sender deg videre til `/intern/`.
- [ ] `heli.eitlandgruppen.no` virker ikke lenger. Det er riktig (tatt bort 12.12.2026). Peker adressen fortsatt til webhotellet, får du «Gone» (410), ikke portalen.
- [ ] Du blir ikke logget ut når du bytter mellom portalen og appen.
- [ ] **Min profil:** endre navn og telefon. Ny e-post krever passord og en kode til den nye adressen.

## 2. Roller per profil

- [ ] Alfa (militær): Safety Manager og landingsplassjef, etter forskriften § 6. Ingen LPOS, ingen ansvarlig leder og ingen leder for samsvarsovervåking.
- [ ] Bravo (EASA): Safety Manager, ansvarlig leder (Accountable Manager) og leder for samsvarsovervåking (Compliance Monitoring Manager).
- [ ] Delta (BSL): ansvarlig leder og flyplassjef er to roller. Rollekombinasjonene vises.
- [ ] En ulovlig kombinasjon stoppes, for eksempel leder for samsvarsovervåking som også leder drift på Bravo.
- [ ] Hver rolle lagres med henvisning til dokumentet der utnevnelsen står.
- [ ] En bruker med lesetilgang kan ikke velges som leder eller stedfortreder. Serveren stopper det også (1.99.1).
- [ ] Deaktiver en bruker. Oppgavene kan flyttes.

## 3. Avdelinger og fagområder

- [ ] De faste avdelingene finnes, blant annet Landingsplassledelse, Operativ avdeling, Vakthold/Sikkerhet og Teknisk avdeling.
- [ ] Legg til og ta ut et medlem rett på avdelingen.
- [ ] Flytt et fagområde til en annen avdeling. En ny sak i det fagområdet går dit.
- [ ] Bremsesystem (RAG) finnes ikke på noen plass (tatt ut 11.12.2026).

## 4. Meld fra og saksgang

- [ ] **Meld fra** på mobil: fem påkrevde felt (tittel, fagområde, dato, beskrivelse og alvorlighet). Alvorligheten må velges. Dato og klokkeslett er fylt ut. Bilde fra kamera er valgfritt.
- [ ] Saken går rett til avdelingen. Safety Manager får samtidig en oppgave om å klassifisere den innen 2 dager.
- [ ] Velg «Konfidensielt». Bare Safety Manager og stedfortreder ser navnet.
- [ ] Merk saken som rapportpliktig. Bravo og Delta viser frist på 72 timer. Alfa viser forskriften § 16, med frist satt lokalt.
- [ ] Registrer at saken er sendt til myndigheten, med kanal og referanse.
- [ ] **Gi tilbakemelding til den som meldte.** Fristen er 14 dager.
- [ ] En sak med høy restrisiko kan bare lukkes av øverste leder (landingsplassjef, flyplassjef eller ansvarlig leder).

## 5. Arbeidslisten og søket (nytt i 1.97.0)

- [ ] **Min oversikt → Venter på deg** viser alt som venter, gruppert etter Over frist, Neste 7 dager, Neste 30 dager, Senere og Uten frist.
- [ ] Antall over frist og antall de neste 7 dagene står øverst.
- [ ] Filtrer på Saker og deretter på Risiko. Bare områder med noe i vises.
- [ ] En rad åpner skjemaet direkte. **Meld fullført** virker fra listen.
- [ ] **Eksporter arbeidslisten** gir et regneark med prioritet, frist og ansvarlig.
- [ ] `Ctrl + K` (`Cmd + K` på Mac) åpner søket fra alle sider i SMS. Knappen **Søk i SMS** gjør det samme.
- [ ] Søk på nummeret til en fare. Faren kommer øverst.
- [ ] Søk på to ord i omvendt rekkefølge. Treffet kommer likevel.
- [ ] Piltastene velger, Enter åpner og Esc lukker.
- [ ] En bruker med lesetilgang finner bare det vedkommende har tilgang til.

## 6. Risiko og sporbarhet

- [ ] Risikomodulen er sperret til matrise, akseptmyndighet og henvisning til håndboken er lagt inn.
- [ ] Lag en fare med risikovurdering, tiltak og verifisering. Koble den til et kravpunkt.
- [ ] **Risiko → Sporbarhet** viser kjeden fra fare til krav, og mangler i kjeden per fare.
- [ ] **Risiko → Barrierer** viser forebyggende og begrensende tiltak for faren.
- [ ] **Rapporter → Sporbarhetsrapport** gir rapporten for hele plassen.
- [ ] Ordet «ORM» står ingen steder.

## 7. Samsvar, revisjon og tilsyn

- [ ] Hver plass har kravregisteret for sitt regelverk. Charlie har både forskriften og EASA.
- [ ] Registrer en revisjon med et funn. Funnet blir en sak med tiltak og vises i kravregisteret.
- [ ] Registrer et «Tilsyn fra myndigheten» og et «Sikkerhetsdirektiv fra myndigheten».
- [ ] **Rapporter → Lag tilsynsmappe** gir ett dokument med policy, roller, fareregister, mål, ledelsens gjennomgang og kravregister med bevis.
- [ ] Ledelsens gjennomgang: sett et sikkerhetsmål koblet til en indikator.

## 8. EASA-modulene (Bravo)

Ta en stikkprøve. Hver modul skal åpne, lagre og vise henvisning til regelverket.

- [ ] **Sikring → Prosedyrer:** kontroller mot ADR.OPS, for eksempel beredskapsplan og språkferdighet.
- [ ] **Sikring → NOTAM**, **Baneforhold**, **Lysstatus**, **Hot spots** og **Omgivelser.** Sendte rapporter og låste registre kan ikke endres eller slettes.
- [ ] **Sikring → Brann og redning:** kategori, redusert nivå og responstidsprøve.
- [ ] **Kontroller:** daglig inspeksjon med sjekkpunkter. Avvik fra forrige gang vises.
- [ ] Sett en bane til stengt. Skjemaet krever bekreftet merking og lys, og de seks punktene før gjenåpning.
- [ ] **Landingsplassregisteret:** sertifikatet med vilkår og status (Master Admin).
- [ ] **Dokumentasjon → Flyplasshåndbok:** ny versjon godkjennes av ansvarlig leder.

## 9. BSL-modulene (Delta)

- [ ] Inspeksjon av ferdselsområdet er satt til to ganger i døgnet, fordi plassen har lufttrafikktjeneste og luftrutetrafikk.
- [ ] **Sikring → Lysstatus**, **Omgivelser** og **Brann og redning** viser BSL-krav, ikke EASA-henvisninger.
- [ ] **Kontroller:** Brann og redning har kontrollene etter BSL E 4-4.
- [ ] **Sikring → Fugl og vilt:** registrer en observasjon og eksporter viltdata.

## 10. Militær plass (Alfa)

- [ ] Kravregisteret har bare punktene fra forskriften (FOR-2025-11-25-2328).
- [ ] Ingen henvisninger til EASA eller BSL.
- [ ] Endringsmelding og **Lag årsrapport** etter § 16 virker, og årsrapporten kan skrives ut.

## 10b. Bytte av regelverk (Master Admin)

- [ ] Endre Delta fra BSL til EASA, så til militær, og tilbake til BSL. Konsesjon, flytyper, lufttrafikktjeneste og luftrutetrafikk er som før.
- [ ] Gjør det samme i en annen rekkefølge. Saker, risikovurderinger, journal og oppgaver er der etter hvert bytte.
- [ ] Myndigheten følger regelverket: MLFM på militær plass, Luftfartstilsynet på EASA og BSL.
- [ ] BSL og EASA sammen stoppes.
- [ ] Åpne SMS som Safety Manager etter byttet. «Bytte av regelverk» vises på Min oversikt. Kontrollene fra det gamle regelverket er ikke i bruk, og journalen sier hva det er byttet fra og til.
- [ ] Velg kontrollene i oppstartsveiviseren og trykk **Ta systemet i bruk**. Registreringene fra før står på kontrollene.

## 11. Skille mellom plasser og kunder

- [ ] En bruker med rolle bare på Bravo ser bare Bravo.
- [ ] **Skriv sikkerhetsmelding** på Bravo. Du kan bare velge plasser hos kunde 1. Echo står ikke i listen.
- [ ] Logg inn som bruker hos kunde 2. Ingen plassnavn, saker eller meldinger fra kunde 1 vises, heller ikke i søket.
- [ ] **Sammenlign plassene** på startsiden viser bare plassene hos samme kunde.
- [ ] Master Admin ser status og antall, men ikke innholdet i sakene og ingen tall under 5.

## 12. LuBaS APP (`eitlandgruppen.no/intern/app/`)

Gjør punktene med én vanlig bruker og én Safety Manager, på Bravo (EASA), Charlie (militær og EASA) og Delta (BSL). Alfa (heli) testes i neste avsnitt.

- [ ] Logg inn på telefonen med e-post, passord og tofaktor. Legg appen på hjemskjermen.
- [ ] Under **Mer** står **LuBaS APP 1.107.0**. Står det et eldre nummer, lukker du appen helt og åpner den igjen.
- [ ] Startsiden viser status og «Venter på deg». Lange lister kan rulles, og ingenting er kuttet.
- [ ] Åpne **Min oversikt** i portalen på PC-en for samme bruker og plass. «Venter på deg» i appen har de samme oppgavene og de samme gruppene (Over frist, Neste 7 dager osv.). Ledelsen ser i tillegg lenken til portalen for oppgaver i andre moduler.
- [ ] Legg appen i bakgrunnen. Legg inn en oppgave til deg selv i portalen. Åpne appen igjen. Oppgaven vises under «Venter på deg» uten at du lukker appen helt.
- [ ] Legg inn en ny oppgave i portalen mens appen står åpen. Trykk **Oppdater** (pilen øverst til høyre) i appen. Oppgaven vises, og appen sier «Oppdatert.».
- [ ] Begynn på **Meld fra** i appen, bytt til portalen og endre noe, og gå tilbake til appen. Teksten din står urørt.
- [ ] Trykk et område (for eksempel **Saker**). Bare det området vises.
- [ ] Skriv litt i **Meld fra**, avbryt, og trykk **Logg ut** under **Mer**. Appen spør før utkastet slettes. **Avbryt** beholder utkastet, og du er fortsatt logget inn. Trykk **Logg ut** igjen og **Logg ut og slett fra telefonen**. Logg inn igjen. Utkastet er borte.
- [ ] Kryss av to egne oppgaver og trykk **Meld 2 fullført**, så en gang til for å bekrefte. Oppgavene er borte fra listen, og saksloggen i portalen har én linje per oppgave.
- [ ] Som Safety Manager: kryss av en oppgave og trykk **Flytt frist for 1**. Uten begrunnelse stopper det. Med begrunnelse flyttes fristen, og den gamle står i historikken.
- [ ] Som lesetilgang: «Venter på deg» vises, men uten avkrysning, «Meld fra» og «Meld fullført».
- [ ] Fanene **Start**, **Inspeksjon**, **Kalender**, **Dokumenter** og **Mer** vises på alle plassene.
- [ ] **Inspeksjon → Registrer inspeksjon** på en kontroll med sjekkpunkter. Hvert punkt må vurderes. Sett ett punkt til **Avvik**. Avviket blir en sak med punktet i merknaden.
- [ ] Registrer samme kontroll igjen. Avviket fra forrige gang vises øverst.
- [ ] Status på flyplass vises i toppen, men endres i portalen (med sjekklistene for EASA og BSL).
- [ ] **Meld fra** krever det samme som i portalen: tittel, fagområde, dato, beskrivelse og alvorlighet. Legg ved et bilde. Saken kommer i SMS med deg som rapportør, og den går til avdelingen som har fagområdet.
- [ ] Skriv litt, lukk appen og åpne igjen. Utkastet er der.
- [ ] Slå på flymodus og send en melding. Slå av flymodus. Meldingen sendes én gang.
- [ ] **Dokumenter** åpner et godkjent dokument. Et dokument som må leses, står også i «Venter på deg».

## 13. Heli-utgaven (`eitlandgruppen.no/intern/heli/`)

- [ ] Appen åpner på Alfa med merket «Heli».
- [ ] **Start vakten**. Vakten står i journalen i portalen. **Avslutt vakten**.
- [ ] **Sett status** til «I drift med restriksjoner» med årsak. Portalen viser samme status.
- [ ] Som vanlig bruker uten vakten: **Sett status** sier at bare ledelsen eller den som har vakten kan endre status. Serveren stopper det også (1.99.0).
- [ ] Som vanlig bruker: **Sektorer** viser sektorene, men ingen knapp for å endre dem.
- [ ] En annen bruker trykker **Ta over vakten**. Den første ser at vakten er tatt over og kan ikke lenger endre status.
- [ ] **Registrer inspeksjon** med avvik. Avviket blir en sak.
- [ ] **Før flyging** viser status, sektorer, siste inspeksjon og vær, og at LuBaS ikke gir klarering.

## 14. E-post, kopi og personvern

- [ ] Du får én samlet e-post om dagen når noe venter. E-posten sier ikke hva det gjelder.
- [ ] Slå av varselet i Min profil. Neste dag kommer ingen e-post.
- [ ] Den daglige krypterte kopien kommer på e-post.
- [ ] **Last ned mine data** gir en fil med det som er lagret om deg.
- [ ] Utskrifter og eksport har LuBaS-logoen, ingen graderingstekst og ingen merking om hvordan innholdet er laget.

## 15. Data blir værende etter en oppdatering

- [ ] **Master Admin → Sikkerhetskopi og lagring → Ta sikkerhetskopi nå.** Kopien vises i listen.
- [ ] Last opp `ny/lpp-app` fra pakken på nytt med WinSCP, uten `config.php` og mappen `data`.
- [ ] Logg inn igjen. Plassene, brukerne, sakene, risikovurderingene og journalen er der.
- [ ] Neste gang det kommer en oppdateringspakke: sjekk det samme etterpå, og at versjonsnummeret er nytt.

## Når du er ferdig

Send listen tilbake med det som ikke virket. Deretter gjenstår brukertesten med fem personer (D10) før piloten hos første kunde.
