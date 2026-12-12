# LuBaS 1.35.0: endringer

Fra gjennomgang 2 (`lubas/gjennomgang-2-1.34.0.md`): leverandørregister. Grunnlag i EAR: ADR.OR.D.010 med AMC1 og GM1–GM2.

## Leverandører og innleide tjenester

- **Hvor:** SMS → Organisasjon og kompetanse → **Leverandører**.
- **Hva registreres:**
  - leverandør og hva som leveres;
  - skriftlig avtale (dokument i dokumentasjonen, eller en referanse);
  - om leverandøren selv har godkjenning, sertifikat eller erklæring, og hvor lenge den gjelder;
  - revisjon før avtalen (en revisjon i SMS, eller en dato);
  - ansvarlig i egen organisasjon;
  - neste evaluering;
  - merknad;
  - om avtalen er avsluttet.
- **Mangler vises på hver leverandør:** ingen skriftlig avtale, godkjenningen er utløpt eller utløper innen 60 dager, ingen revisjon før avtalen (når leverandøren arbeider under plassens godkjenning), ingen ansvarlig, og evaluering som har forfalt eller ikke har dato.
- **Oppgaver på Min oversikt:** den ansvarlige (eller Safety Manager) får en oppgave 30 dager før evalueringen, og 60 dager før godkjenningen hos leverandøren utløper.
- **Bevis:** en leverandør kan kobles som bevis til et krav i kravregisteret (ny type «Leverandør»).
- **Søk:** leverandører gir treff i søket.
- **Tilsynsmappen:** aktive leverandører står under Organisasjon og roller.

## Tilgang

- Ledelsen registrerer og endrer. Alle på landingsplassen kan lese.
- Serveren ignorerer endringer i leverandørregisteret fra andre (som for de andre innstillingene).

## Kravregisteret

ADR.OR.D.010 har nå dekningen «Støttet».

## Data

Nytt felt `suppliers` i SMS-dataene. Ingen migrering. Ingen data endres eller slettes.
