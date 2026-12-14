# LuBaS 1.103.0: endringer

Opplæring i styringssystemet (Liam 14.12.2026). Alt i 1.100.0 og 1.102.0 er med.

## Egen side for opplæring

- **Opplæring** står i menyen under landingsplassen i portalen og under **Mer** i appen. Alle med tilgang til plassen har siden.
- Serveren velger opplæringen etter rollen og plassprofilen (militær, EASA, BSL). De sentrale opplæringene står i `lpp-app/innhold/opplaering.json`: styringssystemet og ditt ansvar (alle), Meld fra, oppgaver og kontroller, LuBaS APP, lesetilgang, ny sak for avdelingsleder, saksflyten og risikovurdering for Safety Manager og landingsplassjef.
- Hver opplæring har tekst, knappen **Les kapitlet** til kapitlet i veiledningen, **Se videoen** når videoen finnes, og kontrollspørsmål.
- Henvisningen til regelverket vises bare for plassens profil: EASA (ADR.OR.D.005(b)(8) og GM1), BSL (BSL A 1-1 § 4 d) og § 5 m)), militær (FOR-2025-11-25-2328 § 6).

## Kontrollspørsmål og kvittering

- Alle svarene må være riktige (kompetansevurdering, ADR.OR.D.017(e)). Feil svar merkes, men fasiten vises ikke. De riktige svarene sendes aldri til nettleseren.
- Bestått gir en kvittering med navn, opplæring, versjon, tid, kanal (portalen eller appen) og antall forsøk som ikke var bestått. Kvitteringen kan skrives ut.
- Kvitteringene kan ikke endres eller slettes i portalen. De er lenket med SHA-256 per landingsplass (ADR.OR.D.017(i)). Oversikten og kvitteringen viser om kjeden er hel.

## Kobling til kompetansekravene

- Hver opplæring kan være bevis for ett eller flere kompetansekrav. De sentrale er koblet til **SMS-opplæring for alt personell** (kp-sms) på EASA-plasser.
- Safety Manager kan i **Oppsett** velge lokale krav som hele opplæringen er bevis for (militære plasser og BSL har ikke kp-sms).
- Et krav er oppfylt når personen har fullført all opplæring som gjelder og er koblet til kravet. Kompetanseoversikten i SMS viser det med dato og «Bevis fra opplæring i LuBaS». En manuell registrering med nyere dato går foran.
- Ikke fullført opplæring er gul (oppgave). Utløpt opplæring er rød.

## Fornyelse og ny versjon

- Safety Manager setter fornyelsen i måneder. EASA: 24 måneder som standard og høyst 24 (ADR.OR.D.017(f)(1)). Militær og BSL: settes lokalt.
- Fornyelse de siste tre kalendermånedene før utløpet gir nytt intervall fra utløpsdatoen.
- Får en opplæring ny versjon som krever ny gjennomgang, må den tas på nytt.

## Oversikt for ledelsen

- Ledelsen ser alle med tilgang til plassen. Avdelingsledere ser egen avdeling. Trykk på et navn for kvitteringene. **Skriv ut oversikten** gir en revisjonsklar utskrift.
- Safety Manager kan slå av opplæringer som ikke gjelder plassen.

## Lokale opplæringer

- Safety Manager lager egne opplæringer under **Lokale opplæringer**: tittel, tekst, video (MP4, lastes opp som fil på plassen), hvem den gjelder for (alle, alle som melder fra, avdelingsledere, ledelsen, en rolle eller en avdeling i SMS), kompetansekrav og kontrollspørsmål.
- Endret tekst, video eller spørsmål gir ny versjon. Safety Manager velger om alle må ta den på nytt. En lokal opplæring arkiveres, den slettes ikke. Kvitteringene står.
- **Kreves for vakten i HeliAPP:** trykker noen **Start vakten** uten bestått opplæring, viser appen en advarsel. Vakten kan startes likevel (Liam 14.12.2026). Det logges, og Safety Manager får en oppgave med frist om sju dager.

## Appen

- **Mer** → **Opplæring** viser det samme som i portalen. Bestått i appen registreres med kanal «LuBaS APP».
- Start viser hvor mange opplæringer som gjenstår.

## Data

- Migrasjon 15: tabellene `opplaering_kvittering`, `opplaering_oppsett` og `opplaering_lokal`. Bare tillegg. Ingen data slettes eller endres.
- Kvitteringene er med i eksporten av landingsplassen og i «Last ned mine data». Ved anonymisering byttes navnet på kvitteringene. Kjeden holder, fordi navnet ikke er med i kontrollsummen.
- Mislykkede forsøk står i loggen (`opplaering.ikke-bestatt`), uten svarene.
