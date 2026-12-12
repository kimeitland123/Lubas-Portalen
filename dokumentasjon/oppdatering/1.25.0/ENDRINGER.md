# LuBaS 1.25.0: endringer

Pakke 2 fra gjennomgangen av SMS-programmet (Liam 12.12.2026). Grunnlag: `lubas/vurdering-sms-programmet-1.23.0.md`, punkt B1 og B2.

## Mottak og klassifisering (B1)

- Nytt første steg **Mottak** i saksgangen: Mottak → Tiltak → Evaluering → Til lukking → Lukket.
- Safety Manager eller stedfortreder tar imot saken og fyller ut:
  - alvorlighet (rapportørens vurdering står som forslag og beholdes);
  - avdeling som får saken til tiltak;
  - rapportplikt til myndigheten, og når dere ble kjent med forholdet;
  - granskning ja eller nei (gir «Betydelig sikkerhetsmessig betydning»);
  - kobling til en fare i risikoregisteret (valgfritt).
- Saken står i «Venter på deg» hos Safety Manager. Fristen for mottak er 2 dager, og kan endres av Master Admin under Frister.
- **Rapportplikt** vises øverst i saken. På EASA- og BSL-plass er fristen 72 timer fra dere ble kjent med hendelsen (ADR.OR.C.030, (EU) 376/2014). Forskriften § 16 har ingen fast frist, så på militær plass vises «Fristen settes lokalt».
- Knappen **Registrer rapport til myndigheten** åpner loggen med saken fylt inn. Når rapporten er registrert, viser saken dato og referanse.
- **Serveren:** en ny sak starter i «Mottak» når den ikke er meldt av Safety Manager eller stedfortreder. Bare de tar saken ut av mottaket. Serveren fører hvem som tok imot og når, og mottaket kan ikke skrives om etterpå.
- Forbedringsforslag følger sin egen gang som før.
- **Ingen data er borte.** Saker fra før 1.25.0 beholder steget de står i.

## Én logg «Til myndigheten» (B2)

- Fanen **Til myndigheten** under Samsvarsovervåking erstatter fanen «Luftfartstilsynet», og finnes for alle profiler.
- Plass med både militær profil og EASA velger myndighet i skjemaet.
- Militær luftfartsmyndighet har typene i forskriften § 16: varsel om forhold som gir risiko for luftfartøy, endring som påvirker godkjenningsvilkårene og årsrapport, i tillegg til svar på tilsyn og annet.
- Myndighetene bruker fortsatt ikke portalen. Loggen viser bare hva landingsplassen har sendt, med kanal, referanse, kvittering og frist.
- Eldre saker til MLFM fra før 1.1.2 ligger i databasen og vises fortsatt ikke.

## Tester

- `test/tilgang.php`: ny sak fra bruker starter i mottak; bruker kan ikke ta den ut; Safety Manager kan, og serveren fører navnet; mottaket kan ikke skrives om. Militær plass registrerer til militær luftfartsmyndighet, EASA-plass ikke; ukjent myndighet avvises.
- `test/nett.js`: mottak i saken, knappen for rapportplikt og registrering i loggen på militær plass.
