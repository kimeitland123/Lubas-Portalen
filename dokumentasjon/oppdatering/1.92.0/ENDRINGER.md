# LuBaS 1.92.0: endringer

Grunnlag: BSL E 4-4 (forskrift om brann- og redningstjeneste) § 8 (3), § 9 (2)–(5), § 10 (4)–(6), § 12, § 13, § 15 og § 16 (4), med veiledningen.

## Kontroller for brann og redning på BSL-plass

- **Hvor:** SMS → Sikring → Kontroller, tjenesten Brann og redning. Ansvarlig er leder brann og redning. Hyppigheten står ikke i forskriften og settes lokalt.
- «Kontroll av slokkemidler og reservebeholdning» (§ 10 (4)–(6)). Reserven på 200 % gjelder bare stor flyplass.
- «Kontroll av utrykningsveier» (§ 12). Store flyplasser og store helikopterplasser.
- «Prøve av samband og alarmsystem for brann og redning» (§ 15). Store flyplasser og store helikopterplasser.
- «Kontroll av verneutstyr for utrykningsstyrken» (§ 16 (4)).
- «Kontroll av flyte- og førstehjelpsutstyr for redning i vann» (§ 8 (3)). Store flyplasser. Tas i bruk der plassen er omgitt av vann eller bløte områder.
- Forebyggende vedlikehold (§ 9 (5)) har fått sjekkpunkter for antall kjøretøyer (§ 9 (3)), plassering på stor helikopterplass (§ 9 (4)) og oppvarmet brannstasjon (§ 13).
- Kontrollen av slokke- og redningsutstyret har fått punkter for klargjøring, tanking og motorstart (§ 9 (2)).
- Kontroller og sjekkpunkter følger plassprofilen: liten plass, stor flyplass og stor helikopterplass får det som gjelder dem. Det regnes ut på serveren.

## Minste antall utrykningskjøretøyer (§ 9 (3) og (4), tabell 3)

- **Hvor:** SMS → Sikring → Brann og redning.
- Viser kravet for kategorien: én hurtigutrykningsbil og null, én eller to hovedutrykningsbiler. Sammenlignes med kjøretøy av typen Brann og redning som er i drift.
- Stor flyplass med for få kjøretøyer får en oppgave om å vurdere kategorien.

## Rettet

- Hyppigheten fra plassprofilen i 1.89.0 (to ganger i døgnet) ble ikke brukt når Master Admin har lagret egne lister. Nå brukes den samme tilpasningen for begge.
- Teksten om lykt på kjøretøy (1.91.0) sier nå «batteridrevet lykt eller annen lysanordning til bruk hvis kjøretøyets lys svikter», slik det står i BSL E 4-1 § 6 (8) b.

## Data

Ingen nye felt. Ingen data slettes. En kontroll som ikke lenger gjelder etter en endret plassprofil, beholdes som lokal med registreringene.
