# LuBaS 1.3.0 (testfase) – endringer

Dato: 11.12.2026. Forrige versjon på serveren: 1.0.0. Pakken har med alt fra 1.1.0 til 1.2.1. Last opp bare denne.

## Ryddeversjon: regelverk som et sett

- Regelverket på en plass er nå en liste: militær, EASA og BSL. Feltene `mil` og `easa` skrives som før, så eldre versjoner leser det samme.
- Koden antok flere steder at «ikke militær» betyr «EASA». Det er ryddet.
- Fasittest: innholdet for militær, EASA, begge, kodetall, mindre kompleks og EASA krysset av senere er sammenlignet med 1.2.1. Det er identisk.

## Samsvarsovervåking for alle regelverk

- Samsvarsovervåking finnes nå på alle plasser, ikke bare EASA.
- Ett kravregister per regelverk:
  - Militært: 94 klarerte punkter fra klareringslisten (roller, kompetansekrav, kontroller, møteforum og regler). 17 av dem viser også EASA-henvisningen på plass med begge.
  - EASA: som før, 137 punkter fra EAR-filen.
  - BSL: 103 punkter. 24 er fra BSL E 4-4 og er kontrollert mot ordrett tekst. 79 er paragrafoverskrifter fra de andre forskriftene, merket «Venter på kildetekst».
- Fanene for rollekombinasjoner og Luftfartstilsynet vises bare der de gjelder.
- Funn rapporteres til accountable manager (EASA), ansvarlig leder (BSL) eller landingsplassjefen (militær).

## Avvik fra krav

- Nytt felles register med samme skjema for alle regelverk.
- Typene følger regelverket. Militær: dispensasjon (§ 19) og særbestemmelse (§ 18), kontrollert mot forskriften. EASA: AltMoC (ADR.OR.A.015), ELOS (ADR.AR.C.020), spesielle vilkår (ADR.AR.C.025), DAAD (artikkel 7) og fly større enn sertifisert utforming (ADR.OPS.B.090), kontrollert mot EAR-filen. BSL: dispensasjon, kompenserende tiltak og særlige konsesjonsvilkår.
- Sikkerhetsvurdering kreves alltid. Godkjent avvik krever vedtak med referanse og dato.
- Kravregisteret viser «Avvik godkjent til …», eller «Avvik utløpt».
- Varsel når et avvik løper ut innen 60 dager, eller når vilkårene skal sjekkes på nytt.

## Nasjonal godkjenning (BSL)

- Bak en bryter som bare Master Admin ser. Av til den slås på.
- BSL kan kombineres med militær, ikke med EASA (serveren avviser det).
- Felt på plassen: plasstype, godkjenning (bare konsesjon, eller konsesjon og TOG), VFR eller IFR, FATO og TLOF samlet eller skilt, D-verdi, kodetall og kodebokstav, lysanlegg, allmenn bruk, og fly- og helikoptertyper med lengde, skrogbredde, seter og masse.
- Regnes ut og lagres ikke: brann- og redningskategori etter tabell 1 og 2 i BSL E 4-4 § 8, stor eller liten plass etter § 3, og utformingsforskriften (E 3-6, E 3-5, E 3-3 eller E 3-2).
- Innhold fra BSL E 4-4: leder brann og redning med plikter etter § 5, utrykningsleder, havariplanøvelse minst hvert halvår og anmodning om katastrofeøvelse minst hvert annet år (§ 7 (4)), og kontroll av synlig og merket utstyr (§ 6 (3)).
- Flyplassjef bruker funksjonen landingsplassjef. Ansvarlig leder bruker funksjonen accountable manager. Begge vises med norsk navn på BSL-plassen.
- Roller fra E 4-1, E 4-2, E 4-3 og A 1-9 har navn og henvisning, men ingen plikter før kildeteksten er på plass.
- Risikovurdering med ICAO-matrisen. Henvisninger til A 1-3 og (EU) 376/2014 i stedet for EASA-henvisninger.

## Avvik fra tidligere beslutninger

- Grunnlaget sier «Én plasstype per plass». BSL-forslaget legger plasstype (helikopterplass eller flyplass) på BSL-delen av plassen. Militære og EASA-plasser har fortsatt ingen plasstype.
- Flyplassjef og ansvarlig leder deler funksjon med landingsplassjef og accountable manager. Det gir ingen ny tilgangsrolle.

## Ikke gjort ennå

- Kravtekst for BSL E 1-1, E 1-2, E 3-5, E 3-6, E 4-1, E 4-2, E 4-3, A 1-9 og A 1-3. Venter på PDF fra Lovdata og kvalitetssikring hos systemeier.
- E 3-2 og E 3-3 (flyplasser) i registeret, ut over overskriftene.
- Rollekombinasjoner for BSL.
- Avvik fra krav i tilsynsrapporten og årsrapporten.
- Modulen «Flybevegelser» for konsesjonsvilkår.
- Helikopterplass som element på en flyplass.
- Engelsk, NOTAM, AIP og ECCAIRS, ekstern pentest og brukertester (som i 1.2.0).
