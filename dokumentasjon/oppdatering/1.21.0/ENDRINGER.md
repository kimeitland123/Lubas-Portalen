# LuBaS 1.21.0: endringer

Gjennomgang av sporbarhet (Liam 11.12.2026): fare → risikovurdering → tiltak → verifisering → lukking → samsvar.

## Resultat av gjennomgangen

| Kontroll | Resultat |
|---|---|
| Hele kjeden i SMS: risikovurdering, sak, tiltak, evaluering, verifisering, lukking | Stemmer. Saken kan ikke lukkes før tiltakene er verifisert. Koblingen ligger begge veier på serveren. Risikovurderingen får forslag om ny plassering, og Safety Manager får oppgaven |
| Fra krav til bevis | Manglet. Merknaden var fritekst uten lenke. Rettet, se under |
| Rapport for revisjon | Manglet. Lagt til, se under |

Kjeden er nå en fast test i nettlesertesten.

## Endringer

- **Bevis per krav.** Ledelsen kobler dokumenter, kontroller, risikovurderinger, møter og revisjoner til hvert krav i kravregisteret. Beviset vises med navn og åpner dokumentet eller posten i SMS.
- Bare type og nummer lagres. Navnet hentes fra det brukeren selv har tilgang til. Samsvarsoversikten viser derfor aldri titler fra dokumenter eller saker brukeren ikke kan åpne. Serveren avviser bevis med annet innhold, ukjent type eller mer enn 50 per krav.
- **Samsvar uten bevis.** Nytt filter i kravregisteret.
- **Revisjonsrapport.** Én rapport per landingsplass: sammendrag per regelverk, åpne funn, avvik fra krav, åpne saker og risikovurderinger i SMS, og hele kravregisteret med vurdering, bevis og merknad. Skriv ut, eller last ned som HTML.
- Merknadsfeltet heter nå «Merknad». Eksisterende merknader er urørt.

Ingen endring i databasen. Eksisterende vurderinger og merknader beholdes. `bevis` er et nytt felt i vurderingen.

## Dekning i portalen

Status for «dekning i portalen» i alle tre kravregistrene er oppdatert (godkjent av systemeier 11.12.2026). Alle regelverk bruker nå de samme ordene: Støttet, Delvis, Mangler, Dokumenteres med bevis og Utenfor portalen. Listen ligger i `innhold/dekning.json` og brukes av `innhold/lag_innhold.py`. Innholdsversjon 2026-12-11.5.

| Regelverk | Før | Etter |
|---|---|---|
| Militær (24) | Ikke vurdert 23, Mangler 1 | Støttet 23, Dokumenteres med bevis 1 |
| EASA (137) | Utenfor portalen 59, Delvis 40, Mangler 28, Dekket 10 | Delvis 49, Utenfor portalen 43, Dokumenteres med bevis 16, Støttet 15, Mangler 14 |
| BSL (199) | Ikke vurdert 133, Dokumenteres i samsvarsoversikten 40, Støttet 22, Utenfor portalen 4 | Støttet 118, Dokumenteres med bevis 42, Delvis 35, Utenfor portalen 4 |

Dekningen sier hva portalen gjør. Plassens egne vurderinger er urørt.
