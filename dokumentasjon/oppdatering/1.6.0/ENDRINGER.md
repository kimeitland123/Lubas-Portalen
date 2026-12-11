# LuBaS 1.6.0 (testfase) – endringer

Dato: 11.12.2026. Forrige versjon: 1.5.0.

Grunnlag: Liams beslutninger 11.12.2026, punkt K1, K3 og K4 (prosjektgrunnlaget avsnitt 2a) og D5 (avsnitt 2b).

## Akseptkriterier (K4)

- Ledelsen legger inn akseptkriteriene under Risiko → Matrise: hvem som aksepterer hvert risikonivå, henvisning til manualen og begrunnelse.
- Hvem som aksepterer, velges blant ledelsesfunksjonene, rollene i Avdelinger og roller eller navngitte personer. En tittel som ikke er en fast funksjon, for eksempel avdelingsleder, legges inn som rolle i Avdelinger og roller.
- Den som kan akseptere et høyere nivå, kan også akseptere et lavere.
- Til kriteriene er lagt inn, er risikomodulen låst: ingen risikovurdering kan sendes til akseptanse eller aksepteres.
- Godkjenningen av kriteriene skjer i manualen. LuBaS fører hvem som la dem inn, og når.

## Rollesjekk og signatur på serveren (K1)

- Aksept, avvisning og stans av restrisiko: serveren regner ut nivået fra matrisen og sjekker at personen kan akseptere det.
- Navn, dato, nivå og henvisning til kriteriene settes av serveren. Det som står i skjemaet, brukes ikke.
- En beslutning som er tatt, kan ikke skrives om. «Gjort kjent for deltakerne» kan fortsatt registreres.
- «Send til akseptanse» fører den som sendte som kvalitetssikrer.
- Lukking av sak: bare ledelsen, avdelingsleder eller den som har tatt saken. Navn og dato settes av serveren.
- Godkjenning av arbeid på plassen: bare ledelsen og avdelingsledere. Navn og tid settes av serveren.

## Revisor og rollekombinasjoner (K3)

- Revisjonsleder velges blant brukerne på plassen. Fritekst godtas ikke for nye revisjoner.
- Den som leder eller er stedfortreder for avdelingen som revideres, kan ikke være revisor der. Safety Manager kan ikke revidere hele SMS-et. Grunnlag: BSL A 1-1 pkt. 4.6, AMC1 ADR.OR.D.005(c).
- Rollekombinasjoner sjekkes på alle regelverk. Ny regel rk15 for BSL-plasser: Safety Manager skal være uavhengig av linjeorganisasjonen (FOR-2003-08-21-1068 § 6 (4)). Tillatt med vilkår om uavhengige tilleggsordninger. Regelen bør kvalitetssikres av systemeier og legges inn i fanen «Rollekombinasjoner» i regnearket.

## Designregler (D5)

- Overskrifter, dialogtitler og faner har vanlig skrift, ikke store bokstaver.
- Menyen kutter ikke tekst.
- SMS-rammen er merket med norsk språk (lang="nb").
- Nettlesertesten kjører axe-core (WCAG 2.2 AA) på portalen og SMS-rammen. Ingen feil i testdataene. Kontrasten på statusfeltet med ekte data sjekkes igjen i kontrollrunden.

## Database

Ingen ny migrasjon. Akseptkriteriene ligger i SMS-registeret.

## Tester

Nye tilgangstester for akseptkriterier, aksept, lukking og revisor. Alle tester er grønne.
