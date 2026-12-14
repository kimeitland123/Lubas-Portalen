# LuBaS 1.99.1: endringer

Rettelser etter at testlisten for piloten ble gått gjennom på en lokal kopi av webhotellet (14.12.2026): oppdatering fra 1.14.0 med data, fem plasser hos to kunder, alle profiler og roller, i portalen, appen og Heli-utgaven. Alt i 1.99.0 er med.

## Tilgang på serveren

- **Roller etter profil.** Portalen viste ikke ansvarlig leder på en ren militær plass, eller leder for samsvarsovervåking på plasser uten EASA. Serveren tok likevel imot dem hvis noen gikk utenom portalen. Nå stopper serveren dem (`Brukeradmin::rolleplan`). Ansvarlig leder: EASA og BSL. Leder for samsvarsovervåking: bare EASA. Roller som finnes fra før, får stå.
- **Lesetilgang som leder.** Portalen viste ikke brukere med lesetilgang i listene over ledere og stedfortredere. Serveren tok likevel imot det. Nå stopper serveren en bruker med lesetilgang som avdelingsleder, stedfortreder i en avdeling eller stedfortreder for en ledelsesfunksjon (`Sms::lesetilgangSomLeder`). Valg som finnes fra før, får stå, så annen lagring ikke stopper og ingen data går tapt.

## Innhold

- **Midlertidige kjøretillatelser** viste «AMC1 ADR.OPS.B.024(d)» også på militære plasser. Henvisningen vises nå bare på EASA-plasser.

## Kontroller under oppstart

- **En ny kontroll ble satt tilbake til «Ikke aktivert».** Mens oppstarten pågår, ble en kontroll som Safety Manager laget eller tok i bruk utenfor oppstartsveiviseren, satt tilbake til ikke i bruk neste gang SMS ble åpnet. Avkrysningen «I bruk på landingsplassen» virket altså ikke. Den kom heller ikke i appen. Nå får kontrollen samme valg i oppstarten som i veiviseren («Tatt i bruk fra» dagens dato), og valget står i journalen. Gjelder både skjemaet og knappen for å ta i bruk.

## Meld fra (Liam 14.12.2026)

- Påkrevd i nye meldinger er tittel, fagområde, dato, beskrivelse og alvorlighet, likt i portalen og i appen. Alvorligheten har ingen standardverdi og må velges. Den er den opplevde alvorligheten til den som melder. Safety Manager kan endre den ved klassifiseringen.
- Dato og klokkeslett er fylt ut med tidspunktet da skjemaet åpnes. Bilde, sted, type, strakstiltak og «Konfidensielt» er valgfrie. Et forbedringsforslag krever bare beskrivelsen.
- Appen spør om fagområde. Saken går til avdelingen som har fagområdet, som i portalen. Før lå alle saker fra appen hos Safety Manager.
- Eldre saker uten alvorlighet er gyldige og kan endres som før.

## Bytte av regelverk

- **Plassprofilen gikk tapt ved bytte.** Tok Master Admin bort BSL, ble konsesjon, flytyper, lufttrafikktjeneste og luftrutetrafikk slettet. Det samme gjaldt lavsikt og vinterbane for EASA, sivil flyplass for militær, og helikopterplass når EASA ble krysset av. Nå tas feltene vare på og kommer tilbake når regelverket krysses av igjen. Portalen fyller dem inn i skjemaet.
- **Ny oppstartsrunde (Liam 14.12.2026).** Første gang Safety Manager åpner SMS etter et bytte, settes kontrollene fra det gamle regelverket til ikke i bruk. Nye kontroller og møteforum venter på valg i oppstartsveiviseren. Det som fortsatt gjelder, står i bruk. Registreringene står, og byttet føres i journalen. Første gang en plass åpnes i 1.99.1, lagres bare regelverket.
- Testet i alle rekkefølger av BSL, EASA og militær, og med militær og BSL sammen. Saker, risikovurderinger, journal, oppgaver og avdelinger blir værende. Myndigheten følger regelverket. BSL og EASA sammen stoppes.

## Adresser

- **heli.eitlandgruppen.no** viste portalen hvis adressen fortsatt pekte til `www/intern` hos Domeneshop. Nå svarer den «Gone» (410). `eitlandgruppen.no/intern/heli/` virker som før. `RESTART.md` og `OPPLASTING.md` sier ikke lenger at adressen virker.

## Oppdatering

- Åpnes portalen mens filene lastes opp, kan gamle og nye filer blandes et øyeblikk, og oppdateringen av databasen stopper uten å endre noe. Den går gjennom ved neste forsøk. Meldingen sier nå at du skal vente et minutt og laste siden på nytt.

## Data

Ingen nye felt, ingen migrasjon. Ingen data slettes.
