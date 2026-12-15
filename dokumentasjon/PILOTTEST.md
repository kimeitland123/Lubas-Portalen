# Testliste for piloten, runde 2 (LuBaS 1.110.0)

Kryss av etter hvert. Skriv ned det som ikke virker, med plass, rolle og hva du trykket på. Bruk gjerne skjermbilder. Ingen passord eller innloggingsdata i det du sender.

Gjør oppdateringen etter `OPPDATERING.md` først. Nederst i menyen skal det stå **LuBaS 1.110.0 (testfase)**.

## Dette er annerledes enn i runde 1

Runde 1 (1.99.1) er bestått. Testrapporten ligger i `LuBaS-1.99.1-TESTRAPPORT-PILOT.md`. Runde 2 prøver det samme systemet fra andre kanter:

- **Andre plassprofiler.** Alfa er militær og BSL. Delta er BSL uten lufttrafikktjeneste. Echo hos kunde 2 er militær. Charlie og Bravo er som før.
- **Andre veier.** Mye starter i appen i stedet for i portalen, og noe gjøres av andre roller enn sist: avdelingsleder, stedfortreder og lesetilgang.
- **Oppdatering fra 1.99.1, ikke fra 1.14.0.** Dataene fra runde 1 skal være der etter oppdateringen.
- **Nytt siden sist:** veiledninger og opplæring (1.100–1.103), kompetanse når en bruker opprettes (1.102), bevisst overstyring (1.105–1.110), utstyr (1.110), utlogging i appen (1.107) og knappen **Oppdater** i appen (1.106).
- **Det som ikke ble sjekket sist:** endringsmelding på militær plass, dokument som må leses i appen, logoen på utskrift og eksport, og det som bare kan prøves på serveren og en ekte telefon.

## Før du starter

Bruk plassene fra runde 1 der det går. Driftsadministrator endrer regelverket og plassprofilen der tabellen sier det. Ingen data skal forsvinne når profilen endres.

| Plass | Profil i runde 2 | Endring fra runde 1 | Brukes til |
|---|---|---|---|
| Alfa | Militær og BSL, helikopterplass | BSL lagt til | Heli-utgaven, to regelverk og vakt med opplæring |
| Bravo | EASA-sertifisert flyplass | Som før | EASA-modulene og bevisst overstyring |
| Charlie | Militær og EASA | Som før | Henvisninger når to regelverk gjelder |
| Delta | BSL, uten lufttrafikktjeneste og uten luftrutetrafikk | Tatt bort i plassprofilen | BSL med en annen plassprofil |
| Echo | Militær, hos kunde 2 | Ny profil | Skille mellom kunder |

Lag også en ny plass, **Foxtrot** (EASA, kunde 1), helt fra start. Den brukes til oppstartsveiviseren og ny bruker med kompetanse.

## 1. Oppdatering og data fra runde 1

- [ ] **Driftsadministrator → Sikkerhetskopi og lagring → Ta sikkerhetskopi nå** før oppdateringen. Kopien vises i listen.
- [ ] Last opp pakken med WinSCP etter `OPPDATERING.md`. Vent til alle filene er oppe før du åpner portalen.
- [ ] Sakene, risikovurderingene, journalen, oppgavene og kontrollene fra runde 1 er der på alle plassene.
- [ ] En melding som lå i kø på en telefon før oppdateringen, sendes én gang etter oppdateringen.
- [ ] `heli.eitlandgruppen.no` gir «Gone» (410), og `lubas.eitlandgruppen.no` sender videre til `/intern/`.

## 2. Roller per profil

**Dette avsnittet byttes ut når den nye rollemodellen (1.111.0) er ferdig.** Den gir Administrator som fullmakt og egne roller etter regelverket per profil, også OSM, MM, Training Manager og tjenesteledere på BSL-plasser. Til da tester du bare dette:

- [ ] Alfa (militær og BSL): rollene fra begge regelverk kan velges. Ingen ansvarlig leder etter EASA og ingen leder for samsvarsovervåking.
- [ ] Echo (militær): bare rollene etter forskriften § 6.
- [ ] Gi en rolle til en bruker med lesetilgang ved å gå via **Brukere** i stedet for SMS. Det stoppes.

## 3. Ny bruker, kompetanse og avdelinger (nytt i 1.102.0)

Bruk Foxtrot.

- [ ] **Brukere → Ny bruker.** Velg en avdeling og en rolle. Kompetansekravene vises.
- [ ] Fyll inn dato tatt på ett krav uten grunnlag. Det stoppes før brukeren opprettes.
- [ ] Fyll inn grunnlag og trykk **Opprett bruker**. Kravet er **Gyldig** i SMS → Organisasjon → Kompetanse. De andre står som **Oppfølging innen** (gult), ikke «Mangler».
- [ ] Prøv en dato frem i tid, og et utløp før dato tatt. Begge stoppes.
- [ ] Journalen viser registreringen med grunnlaget. Grunnlaget kan ikke endres etterpå.
- [ ] Som vanlig bruker: prøv å legge inn kompetanse på deg selv. Det går ikke.
- [ ] Flytt en person til en annen avdeling. Krav som ikke er registrert, får oppfølging om 30 dager.
- [ ] **Kontroller → Registrer sist utført før LuBaS** på en kontroll uten gjennomføringer. Neste frist regnes fra datoen, og knappen er borte etterpå.

## 4. Meld fra og saksgang, startet i appen

Gjør punktene i appen med en vanlig bruker på Charlie. Følg saken i portalen som avdelingsleder.

- [ ] **Meld fra** i appen med bilde. Saken kommer til avdelingen som har fagområdet.
- [ ] Bytt språk i Meld fra til engelsk og send en melding. Saken kommer inn som vanlig.
- [ ] Velg «Konfidensielt» i appen. Avdelingslederen ser ikke navnet. Safety Manager gjør det.
- [ ] Som avdelingsleder: legg inn et tiltak og sett det til fullført. Prøv å sette det til **Verifisert** selv. LuBaS ber om begrunnelse (bevisst overstyring).
- [ ] Merk en sak som rapportpliktig på Alfa (militær og BSL). Skriv ned hvilken myndighet og frist som vises. Det er ikke testet før.
- [ ] Prøv å lukke en rapportpliktig sak før den er registrert som rapportert. LuBaS ber om begrunnelse.
- [ ] **Gi tilbakemelding til den som meldte.** Skriv ned hvor den som meldte, ser tilbakemeldingen.

## 5. Arbeidslisten og søket

Bruk stedfortreder for Safety Manager på Bravo.

- [ ] «Venter på deg» viser også oppgavene stedfortrederen har fått fordi Safety Manager er borte.
- [ ] Flytt fristen for samme tiltak tre ganger. Tredje gang ber LuBaS om begrunnelse.
- [ ] **Eksporter arbeidslisten.** Åpne regnearket og sjekk at fristene er de samme som i listen.
- [ ] Søk etter en sak fra runde 1 med et ord fra beskrivelsen, ikke tittelen.
- [ ] Som lesetilgang på Bravo: søk etter et ord du vet står i en sak på Charlie. Ingen treff.

## 6. Risiko og sporbarhet

Bruk Delta.

- [ ] Lag en fare med risikovurdering og to tiltak. Sett ett tiltak til **Verifisert** uten at det er registrert som implementert. LuBaS ber om begrunnelse.
- [ ] Koble faren til et kravpunkt i BSL-kravregisteret. **Risiko → Sporbarhet** viser kjeden og hva som mangler.
- [ ] Prøv å akseptere en risiko over ditt mandat. Det stoppes uten mulighet til å gå videre.
- [ ] **Rapporter → Sporbarhetsrapport** for Delta kan skrives ut. Utskriften har LuBaS-logoen.

## 7. Samsvar, endringer og myndighet

- [ ] Alfa: kravregisteret har både forskriften og BSL. Ingen EASA-henvisninger.
- [ ] Alfa: lag en **endringsmelding** etter forskriften og last den ned. (Ikke sjekket i runde 1.)
- [ ] Bravo: registrer en endring og prøv **Registrer at endringen er innført** før risikovurderingen er akseptert. Knappen blir **Registrer likevel**, og begrunnelse kreves.
- [ ] Bravo: en endring som krever forhåndsgodkjenning fra myndigheten, kan ikke innføres før godkjenningen er registrert.
- [ ] Registrer et tilsyn fra myndigheten med et funn. Saken fra myndigheten kan ikke lukkes før lukkedatoen fra myndigheten er registrert.

## 8. EASA (Bravo og Charlie)

- [ ] Charlie: en sak og en kontroll viser henvisning både til forskriften og til EASA der begge gjelder.
- [ ] Bravo: sett plassen til **I drift med restriksjoner**. Sett den tilbake til **I drift** mens en påkrevd kontroll er forfalt. LuBaS ber om begrunnelse, og statuslinjen viser «Åpnet med overstyring».
- [ ] Bravo: trekk tilbake prosedyren en kontroll er innført av. Registrer kontrollen. LuBaS ber om begrunnelse.
- [ ] Bravo: **Dokumentasjon → Flyplasshåndbok**, ny versjon godkjent av ansvarlig leder.

## 9. BSL med en annen plassprofil (Delta)

- [ ] Inspeksjon av ferdselsområdet er ikke lenger satt til to ganger i døgnet. Skriv ned hva den står til.
- [ ] **Sikring → Lysstatus**, **Omgivelser** og **Brann og redning** viser BSL-krav, ikke EASA-henvisninger.
- [ ] Profilen tilbake til lufttrafikktjeneste og luftrutetrafikk. Inspeksjonen går tilbake til to ganger i døgnet, og ingen registreringer er borte.

## 10. Utstyr (nytt i 1.110.0)

Bruk Bravo og Delta.

- [ ] **Kontroller → Utstyr → Registrer utstyr** med hyppighet. På Bravo står hyppigheten fra AMC, eller «Settes lokalt».
- [ ] Registrer en kontroll av utstyret med **Avvik**. Merknad kreves, og utstyret er **Ute av drift**.
- [ ] Ansvarlig for utstyret har en oppgave i «Venter på deg», også i appen.
- [ ] Koble utstyret til en kontroll. Registrer kontrollen mens utstyret er ute av drift. LuBaS ber om begrunnelse.
- [ ] Prøv å slette utstyr med kontroller. Det går ikke, det kan bare fases ut.
- [ ] En vanlig bruker kan registrere kontroll og melde utstyret i drift, men ikke endre hyppighet eller ansvarlig.

## 11. Bevisst overstyring og siden Bevisste avvik (nytt i 1.105–1.110)

- [ ] Uten begrunnelse lagres ingenting. Prøv å sende tomt felt i ett av punktene over.
- [ ] Safety Manager får en oppgave med frist på 7 dager for hver overstyring. Overstyrer Safety Manager selv, får landingsplassjefen (på Bravo ansvarlig leder) oppgaven.
- [ ] **Bevisste avvik** under landingsplassen viser alle overstyringene fra testen. Filtrer på regel og person.
- [ ] **Oppsummering** per regel og per person. **Eksporter CSV** og **Skriv ut rapport**. Utskriften har logoen og ingen graderingstekst.
- [ ] Vurder en overstyring med **Følg opp** og merknad. Du kan ikke vurdere din egen.
- [ ] Som vanlig bruker: siden viser bare dine egne overstyringer.
- [ ] **Oppsett** (Safety Manager): gjør regelen for status om til sperre på Bravo. Prøv punktet i avsnitt 8 igjen. Nå stoppes det uten mulighet til å gå videre. Charlie har fortsatt regelen, ikke sperren.

## 12. Veiledninger og opplæring (nytt i 1.100–1.103)

- [ ] **Veiledning** som vanlig bruker, avdelingsleder, lesetilgang og Safety Manager. Hver ser bare sine veiledninger.
- [ ] På Alfa står ingen EASA-kapitler. På Bravo står ingen kapitler for militær plass.
- [ ] Søk i veiledningen med to ord. Treffet åpner kapitlet.
- [ ] **Opplæring** i portalen: ta en opplæring og svar feil på ett spørsmål. Feilen merkes, men fasiten vises ikke.
- [ ] Svar riktig på alt. Kvitteringen kan skrives ut. På Bravo blir kravet «SMS-opplæring for alt personell» oppfylt i kompetanseoversikten.
- [ ] Ta en annen opplæring i appen under **Mer → Opplæring**. Kvitteringen viser kanal «LuBaS APP».
- [ ] Safety Manager på Alfa lager en lokal opplæring for vakt med **Kreves for vakten i HeliAPP**.
- [ ] Ledelsen ser oversikten per person og kan skrive den ut. Avdelingslederen ser bare egen avdeling.

## 13. LuBaS APP på ekte telefon (`eitlandgruppen.no/intern/app/`)

Bruk avdelingsleder og lesetilgang på Delta og Charlie. Sist ble appen testet i nettleseren på PC. Nå skal den testes på telefon.

- [ ] Logg inn på telefonen og legg appen på hjemskjermen. Den åpner fra ikonet uten adresselinje.
- [ ] Under **Mer** står **LuBaS APP 1.110.0**.
- [ ] Ta bilde med kameraet i **Meld fra**. Bildet kommer med saken.
- [ ] Slå på flymodus og send to meldinger. Slå av flymodus. Begge sendes én gang.
- [ ] Legg appen i bakgrunnen, legg inn en oppgave i portalen, og åpne appen igjen. Oppgaven vises.
- [ ] Legg inn en ny oppgave i portalen mens appen står åpen. Trykk **Oppdater** (pilen øverst til høyre). Appen sier «Oppdatert.», og oppgaven vises.
- [ ] Trykk **Oppdater** uten nett. Appen sier at telefonen ikke har nett.
- [ ] **Dokumenter** åpner et godkjent dokument. Et dokument som må leses, står i «Venter på deg». (Ikke sjekket i runde 1.)
- [ ] Som avdelingsleder: **Meld 2 fullført** på to oppgaver fra egen avdeling.
- [ ] Som lesetilgang: ingen avkrysning, ingen **Meld fra** og ingen **Meld fullført**.
- [ ] **Registrer inspeksjon** med utstyr som er ute av drift. Appen viser det som mangler, med **Avbryt** og **Fortsett likevel**.
- [ ] Skriv et utkast, trykk **Logg ut** og velg **Avbryt**. Utkastet er der. Logg ut med **Logg ut og slett fra telefonen**. Logg inn som en annen bruker på samme telefon. Ingenting fra den første brukeren vises.

## 14. Heli-utgaven (Alfa, militær og BSL)

- [ ] Appen åpner på Alfa med merket «Heli».
- [ ] **Start vakten** uten bestått opplæring for vakten. Appen krever begrunnelse før vakten startes. Safety Manager får en oppgave.
- [ ] Ta opplæringen og start vakten på nytt. Ingen advarsel.
- [ ] Sett status til **Stengt** med årsak. Sett den tilbake til **I drift** mens en kontroll har åpent avvik. Appen ber om begrunnelse.
- [ ] En annen bruker trykker **Ta over vakten**. Den første kan ikke lenger endre status, heller ikke ved å laste appen på nytt.
- [ ] **Før flyging** viser status, sektorer, siste inspeksjon og vær, og at LuBaS ikke gir klarering.

## 15. Skille mellom plasser og kunder

- [ ] Echo (militær, kunde 2): ingen plassnavn, personer, saker, overstyringer, opplæringer eller utstyr fra kunde 1, heller ikke i søket.
- [ ] **Bevisste avvik** og opplæringsoversikten på Echo viser bare Echo.
- [ ] **Sammenlign plassene** viser bare plassene hos samme kunde.
- [ ] Driftsadministrator ser status og antall, men ikke innholdet og ingen tall under 5.

## 16. E-post, kopi og personvern på serveren

Disse kunne ikke testes lokalt i runde 1.

- [ ] Invitasjon, kode ved ny e-post, daglig varsel og kryptert kopi kommer fram fra Domeneshop. Sjekk også søppelpost.
- [ ] Den daglige e-posten sier ikke hva det gjelder.
- [ ] **Last ned mine data** har ikke passord eller tofaktornøkkel. Skriv ned om opplæringskvitteringene og overstyringene dine er med.
- [ ] Utskrift og eksport fra saker, sporbarhet, opplæring og bevisste avvik har LuBaS-logoen, ingen graderingstekst og ingen merking om hvordan innholdet er laget. (Logoen ble ikke sjekket i runde 1.)

## Når du er ferdig

Send listen tilbake med det som ikke virket. Avsnitt 2 testes på nytt når den nye rollemodellen er ferdig. Deretter gjenstår brukertesten med fem personer (D10) før piloten hos første kunde.
