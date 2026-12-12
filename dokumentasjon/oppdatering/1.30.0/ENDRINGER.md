# LuBaS 1.30.0: endringer

Pakke 3 fra gjennomgangen av SMS-programmet (Liam 12.12.2026). Grunnlag: `lubas/vurdering-sms-programmet-1.23.0.md`, punkt B3, B4, C1 og C2.

## Mottak parallelt med tiltak (Liam 12.12.2026)

Liam valgte at mottaket skal gå parallelt med tiltak, ikke før.

- En ny sak går rett til avdelingen for tiltak, slik som før 1.25.0.
- Samtidig står saken i «Venter på deg» hos Safety Manager eller stedfortreder, med frist for klassifisering (2 dager, kan endres under Frister).
- Klassifiseringen er den samme som før: alvorlighet, avdeling, rapportplikt, granskning og kobling til fare. Knappen heter **Lagre klassifisering**. Saken blir der den er.
- Gjelder saker meldt fra 12.12.2026. Eldre saker får ingen oppgave.
- Saker som står i steget «Mottak» (meldt mens 1.25.0–1.29.0 var i bruk), behandles som før: **Fullfør mottak og send til tiltak**.
- **Serveren:** bare Safety Manager eller stedfortreder kan klassifisere. Navn og tid settes av serveren, og klassifiseringen kan ikke skrives om etterpå. Serveren setter ikke lenger nye saker i «Mottak».
- Rapportplikten, fristen på 72 timer og knappen til loggen «Til myndigheten» virker som før.

## Sporing per fare (B4)

- Risikovurderingen har en ny del, **Sporing**, i sju trinn: farer, hendelser og saker, tiltak, verifisering og effekt, aksept, endringer og arbeid, og krav i samsvarsovervåkingen.
- Hvert trinn viser om noe mangler.
- Kravene hentes fra samsvarsovervåkingen der risikovurderingen er koblet som bevis, og fra kravpunktet på sakene.

## Søk i alle moduler (B4)

- Søket på Min oversikt er for alle brukere. Før var det bare for Safety Manager.
- Søket finner nå også endringer, arbeid, kontroller, dokumenter og kravpunkter.
- Hver bruker får bare treff i det hen har tilgang til. Saker følger de samme reglene som før. Dokumenter kommer fra serveren, som bare gir godkjente versjoner til vanlige brukere.

## Sikkerhetsmål (B3)

- Ny del **Sikkerhetsmål** i Sikkerhetsbilde. Safety Manager, landingsplassjef og ansvarlig leder setter mål, med år, ansvarlig og henvisning.
- Hvert mål kobles til én eller flere indikatorer. Målverdien er den grønne grensen på indikatoren, og varslingsnivået er den gule.
- Status: Nås, Varsel, Nås ikke eller Ikke målt.
- Når et mål ikke nås, får den ansvarlige en oppgave. **Opprett sak** lager en sak med verdiene som grunnlag.
- Ledelsens gjennomgang viser sikkerhetsmålene med indikator, verdi og status (ADR.OR.D.005(b)(5), BSL E 4-1 § 5, FOR-2025-11-25-2328 § 6).
- Serveren lar bare ledelsen endre sikkerhetsmålene.

## BSL-innhold (C1)

Fra ordrett tekst. Fast hyppighet bare der forskriften har den.

| Kontroll | Hjemmel | Hyppighet |
|---|---|---|
| Rutinemessig inspeksjon av ferdselsområdet og tilstøtende områder | BSL E 4-2 § 6 (1)–(4) | Når plassen er i bruk. Minst to ganger i døgnet med lufttrafikktjeneste og luftrutetrafikk |
| Inspeksjon som grunnlag for vedlikehold | BSL E 4-2 § 6 (5) | Settes lokalt |
| Praktisk øvelse for brann- og redningspersonellet | BSL E 4-4 § 16 (1) | Regelmessig, settes lokalt |
| Forebyggende vedlikehold av utrykningskjøretøy og utstyr | BSL E 4-4 § 9 (5) | Settes lokalt. Veiledningens forslag står som hjelpetekst |

- Alle fire er merket «Krevd av regelverket».
- Fanen **Rollekombinasjoner** vises også for BSL-plasser.
- Kontrollvinduet viser hyppigheten og merknaden fra innholdet.

## Militær plass (C2)

- Nye dokumenttyper: **Avtale med sivil flyplass (§ 8)** og **Prosedyre for særbestemmelse (§ 18)**. De vises på militære plasser også når Master Admin har egne typer.

## Ikke bygget, med vilje

- **Malbibliotek for militære kontroller:** strider mot beslutningen om ingen sentrale kontroller for militære plasser. Plassen kan fortsatt hente inn egne kontroller med import (K12) og kopi fra en annen plass (K19).
- **Ferdighetssjekk som egen type:** ferdighetssjekker legges inn som kompetansekrav med lokal gyldighet. Det var en tidligere beslutning, og den gjelder fortsatt.

## Rettet

- Ansvarlig for tiltak i risikovurderingen viste en intern kode. Nå vises navnet.

## Tester

- `test/tilgang.php`: sikkerhetsmål settes bare av ledelsen. Ny sak går til tiltak; bare Safety Manager klassifiserer; klassifiseringen låses; en sak i steget «Mottak» tas bare ut av Safety Manager.
- `test/nett.js`: sporing på risikovurderingen, søk etter saker og kravpunkter, sikkerhetsmål som ikke nås, med oppgave og sak, og klassifisering av en sak som er til tiltak.
