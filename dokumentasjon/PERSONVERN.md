# Personopplysninger i LuBaS

Beskrivelsen kan legges ved databehandleravtalen. Den gjelder LuBaS 1.22.0.

## Roller

- **Kunden** (operatøren av landingsplassen) er behandlingsansvarlig for dataene om egen landingsplass.
- **Eitland Gruppen** er databehandler for kundens data. Eitland Gruppen er behandlingsansvarlig for brukerkontoene og loggen.

## Hvem det gjelder

Ansatte og andre som kunden gir tilgang til LuBaS. Personer som er nevnt i saker, tiltak, møter og dokumenter.

## Hvilke opplysninger, og hvorfor

| Opplysning | Hvor | Formål |
|---|---|---|
| Navn, e-post og telefon (frivillig) | Brukerkontoen | Innlogging, varsler, og å vise hvem som har ansvar |
| Rolle, landingsplasser og funksjoner, med periode | Brukerkontoen og rolleregisteret | Tilgangsstyring og dokumentasjon av ansvar (krav i regelverket) |
| Innloggingstider, mislykkede forsøk og IP-adresse | Brukerkontoen og loggen | Sikkerhet og sporing av endringer |
| Hvem som meldte, behandlet, godkjente og lukket en sak | SMS | Sikkerhetsstyring etter regelverket |
| Navnet på den som meldte en konfidensiell sak | Egen tabell, kryptert | Bare Safety Manager og den som meldte, ser navnet |
| Vurdering av rettferdig kultur | Egen tabell | Bare Safety Manager ser den |
| Ansvar for tiltak, kontroller, oppgaver og roller | SMS | Oppfølging |
| Kompetanse og opplæring med gyldighet | SMS | Krav til kompetanse i regelverket |
| Kvitteringer for opplæring i LuBaS (hvem, hva, når, kanal, antall forsøk) | Egen tabell, lenket med kontrollsum | Kompetansevurdering og opplæringsjournal (ADR.OR.D.017(e) og (i)) |
| Bevisste overstyringer (hvem, når, regel, hva, begrunnelse, vurdering) | Egen tabell, og loggen med kjede | Oppfølging av sikkerheten i styringssystemet, underlag for ledelsens gjennomgang |
| «Lest og forstått» per dokument | Dokumentasjonen | Dokumentstyring |
| Hvem som vurderte et krav | Samsvarsovervåkingen | Samsvarsovervåking |
| Utkast til «Meld fra» og meldinger som venter på nett, med bilder | Bare på brukerens telefon, i appen | Så en melding ikke går tapt uten nett. Sendes når det er nett. Utkast slettes etter 14 dager. Ved utlogging spør appen før det som ikke er sendt, slettes (1.107.0) |

LuBaS skal ikke brukes til helseopplysninger eller andre særlige kategorier. Informasjon som må skjermes, holdes utenfor.

## Hvem som ser hva

- Tilgangen styres på serveren. Nettleseren får aldri data fra andre landingsplasser.
- Brukere på en landingsplass ser navnet på kollegaer på samme plass.
- Konfidensielle saker viser ikke hvem som meldte, unntatt for Safety Manager og den som meldte.
- Driftsadministrator (Eitland Gruppen) ser brukerkontoer og logg, men ikke innholdet på landingsplassene.

## Rettighetene til de registrerte

| Rettighet | Slik gjøres det i LuBaS |
|---|---|
| Innsyn i egne opplysninger | Brukeren velger «Last ned mine data». Med: kontoen, tilgangen, loggen over egne handlinger og postene på egne plasser der brukeren er nevnt |
| Innsyn på forespørsel til kunden | Safety Manager velger «Hent personopplysninger» på brukeren. Med: kontoen og postene på plassene der personen er nevnt. Loggen over personens handlinger hentes av Driftsadministrator |
| Retting | Brukeren endrer navn og telefon under «Min profil». E-post endres med kode til den nye adressen |
| Sletting når en person slutter | Brukeren deaktiveres, og Safety Manager velger «Anonymiser». Navn og e-post byttes ut med «Tidligere ansatt» overalt. Sakene og historikken blir liggende, fordi de er dokumentasjon etter regelverket |

Innsyn og anonymisering står i loggen.

På EASA-plasser skal opplæring, kompetanse og kjøretillatelser kunne knyttes til personen i minst fire år etter at arbeidsforholdet sluttet, eller til området er revidert av myndigheten (ADR.OR.D.035(d)(5) og (7)). Anonymiser først da.

## Det som ikke endres ved anonymisering

- **Journalen og loggen** kan ikke endres. De er bevis på hva som skjedde. De slettes etter oppbevaringstiden.
- **Rapporter sendt til myndigheten** beholdes slik de ble sendt.
- **Sikkerhetskopier** tatt før anonymiseringen har fortsatt navnet. Daglige kopier slettes etter 30 dager. Kopien som tas rett før anonymiseringen, og andre kopier tatt for hånd, slettes ikke automatisk i dag. Det løses med oppbevaringstiden.

## Lagring og sikkerhet

- Webhotell i Norge (Domeneshop). Database og filer ligger hos webhotellet.
- Passord lagres som sikker hash. Tofaktornøkkelen og navnet i konfidensielle saker lagres kryptert.
- Loggen er kjedet med kontrollsum, så endringer kan oppdages.
- Én kryptert kopi i døgnet sendes på e-post til en adresse som Driftsadministrator har valgt, utenfor webhotellet. Bare Driftsadministrator har nøkkelen. Webhotellet kan ikke åpne kopien.
- E-postvarsler sier ikke noe om innholdet i saker. De har bare tall, uten navn og uten landingsplass.
- For at hver ting bare skal varsles én gang, lagrer portalen hva som er varslet til hver bruker (id-er og datoer, ikke innhold). Det som ikke venter lenger, tas ut ved neste kjøring.

## Underleverandører

| Leverandør | Hva | Hvor |
|---|---|---|
| Domeneshop | Webhotell, database og e-post | Norge |

## Oppbevaringstid

Godkjent av systemeier 12.12.2026, etter ADR.OR.D.035. De samme tidene gjelder for alle plasser.

| Data | Oppbevaringstid |
|---|---|
| Saker, tiltak, møter, revisjoner, kontroller, journal og logg | 5 år etter at posten ble laget eller sist endret |
| Risikovurderinger | Så lenge systemet, prosedyren eller aktiviteten finnes, og minst 5 år |
| Fareregisteret | Gjeldende versjon alltid. Eldre versjoner 5 år |
| Opplæring, kompetanse, språkferdighet og kjøretillatelser | 4 år etter at arbeidsforholdet sluttet, eller til området er revidert av myndigheten |
| Sertifikat, alternative samsvarsmåter og avvik fra krav | Så lenge de gjelder, og minst 5 år |
| Avtaler med andre organisasjoner | Så lenge avtalen gjelder, og minst 5 år |
| Dokumentasjon | 5 år etter at versjonen ble erstattet |
| Deaktivert brukerkonto | Anonymiseres 4 år etter deaktivering, eller før når ingen krav står i veien |
| Daglige sikkerhetskopier | 30 dager |
| Andre sikkerhetskopier | 90 dager |

- Portalen sletter ikke selv. Ledelsen får varsel når poster når oppbevaringstiden på fem år.
- Fra 1.40.0 tar serveren vare på en kompetanseregistrering som endres eller fjernes. Historikken kan ikke endres eller slettes.
- Fra 1.105.0 lagres hver bevisste overstyring med navn, tid, regel, hva og begrunnelse, og ledelsens vurdering. Den kan ikke endres eller slettes i portalen. Ved anonymisering byttes navnet, begrunnelsen står. Overstyringene er med i innsyn og eksport. Fra 1.108.0 står navnet og begrunnelsen også på saken, tiltaket eller endringen som ble overstyrt, i SMS-registeret. Fra 1.109.0 gjelder det også statusen for plassen og gjennomføringer av kontroller. Der byttes navnet ved anonymisering, som for resten av registeret. Fra 1.110.0 har utstyrsregisteret navnet på den som er ansvarlig for utstyret og den som utførte hver kontroll. Det ligger i SMS-registeret og anonymiseres på samme måte.
- Fra 1.103.0 lagres en kvittering når en opplæring i LuBaS er bestått. Kvitteringen kan ikke endres eller slettes, og har samme oppbevaringstid som opplæring og kompetanse. Ved anonymisering byttes navnet på kvitteringen. Svarene på kontrollspørsmålene lagres ikke, bare at alle var riktige og hvor mange forsøk som ikke var bestått.
