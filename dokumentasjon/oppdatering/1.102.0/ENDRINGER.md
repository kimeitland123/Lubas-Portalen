# LuBaS 1.102.0: endringer

Mål: ingenting skal være rødt dag 1. Det som allerede er gjort når noe legges inn i LuBaS, registreres med dato og grunnlag. Det som virkelig mangler, vises som en oppgave med frist (gult), ikke som avvik. Ingen data slettes.

## Ny bruker: kompetanse ved opprettelse

- **Brukere → Ny bruker** viser alle kompetansekravene personen får i avdelingen og rollene som er valgt: rollene, alt personell (EASA), ferdsel på flyoperative flater (avdelinger merket airside) og krav til alle i avdelingen.
- For hvert krav: dato tatt, utløp (regnes fra gyldigheten når feltet står tomt) og nivå for språkferdighet. Grunnlaget, for eksempel «Kursbevis sett, kopi i personalmappen», kreves når en dato er fylt inn.
- Krav uten dato får **Oppfølging innen** (valgt dato, ellers 30 dager). Det vises gult til fristen, rødt etter.
- Feil i datoene vises før brukeren opprettes, så ingenting blir halvveis.
- **Flere brukere**: kravene i avdelingen får oppfølging om 30 dager. Datoene registreres etterpå under Kompetanse i SMS.
- Det gamle feltet «Kurs for flyoperative flater» er tatt bort. Det skrev til et krav som ikke finnes, så det ble aldri vist. Registreringer som alt er lagret, står urørt.

## Ny rolle eller avdeling i SMS

- Får en person en rolle eller kommer i en avdeling med kompetansekrav, får kravene som ikke er registrert, oppfølging om 30 dager. Det vises gult, ikke «Mangler».
- Det samme gjelder et nytt krav til alle i en avdeling.
- Krav som Master Admin legger til sentralt på en rolle, er ikke med ennå. De vises som «Mangler» til de er registrert.

## Kontroller og møteforum

- En kontroll eller et møteforum som tas i bruk etter oppstarten (også et påkrevd som Master Admin legger til), får første frist regnet fra dagen det ble tatt i bruk. Før ble det «Ikke registrert» (rødt) med en gang.
- **Registrer sist utført før LuBaS** (Kontroller) og **Registrer sist gjennomført før LuBaS** (Møter): dato og grunnlag. Neste frist regnes fra datoen. Knappen vises bare når det ikke er registrert noe i LuBaS ennå.
- En gjennomføring fra før LuBaS teller ikke i indikatoren «Kontroller utført i tide».

## Revisjonssikkert, og sjekket på serveren

- Serveren sjekker datoene (gyldig dato, ikke frem i tid, utløp ikke før dato tatt) og at grunnlaget er skrevet.
- Serveren setter hvem og når (`prior.by`, `prior.byId`, `prior.at`). Det klienten sender, brukes ikke.
- Hver registrering føres i journalen, både i SMS og i tabellen `journal`, som ikke kan endres.
- Grunnlaget kan ikke endres senere. Fornyes en kompetanse, arkiveres den gamle registreringen med grunnlaget under Tidligere registreringer (som før).
- Sist utført og sist gjennomført før LuBaS registreres bare av ledelsen (Safety Manager, landingsplassjef, ansvarlig leder, CMM, stedfortredere og Full SMS-meny).

## Sikkerhet: kompetanse fra vanlige brukere

- Før kunne en vanlig bruker legge inn kompetanse på seg selv eller andre ved å gå utenom skjermbildet. Nå lagrer serveren kompetanse bare fra ledelsen og lederen (eller stedfortrederen) for avdelingen personen er i. Det er samme regel som i skjermbildet.

## Dette kan fortsatt være rødt, og skal være det

- **Ingen har rollen**: en påkrevd rolle uten person er et reelt hull i organisasjonen.
- **Utløpt kompetanse**, **forfalt oppfølging** og **forfalt kontroll eller møte**: fristen er passert.
- **Revisjon planlagt, dato passert**.
- **Kategorien for brann og redning er ikke fastsatt** (EASA): plassen kan ikke drives uten den.
- Kontroller og møteforum som ble tatt i bruk før 1.102.0 uten gjennomføring: LuBaS vet ikke når de ble tatt i bruk. Bruk **Registrer sist utført før LuBaS**.
- Lest og forstått er ikke rødt. Det er en oppgave for personen, og bare personen selv kan bekrefte.

## Tester

- `test/tilgang.php`: 17 nye tester for kompetanse fra vanlige brukere, grunnlag, datoer, stempel, journal, historikk, kontroller og møter.
