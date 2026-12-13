# LuBaS 1.90.0: endringer

Grunnlag: BSL E 4-1 (forskrift om bakketjeneste ved flyplasser) § 10.

## Fugl og vilt på BSL-plass

- **Hvor:** SMS → Sikring → Fugl og vilt.
- Teksten viser kravene i BSL E 4-1 § 10 for plassen. Den følger plassprofilen: lufttrafikktjeneste og stor flyplass.
- **Lufttrafikktjenesten underrettet (§ 10 (2) c):** Med lufttrafikktjeneste i plassprofilen har skjemaet for en observasjon en avkrysning. Viltloggen viser at lufttrafikktjenesten er underrettet.
- **Eksporter viltdata:** Ny knapp. Henter observasjoner og kollisjoner som regneark (CSV med semikolon). Gjelder alle profiler.
- **Oversendt viltdata (§ 10 (1) b):** Stor flyplass registrerer hver oversendelse med dato, periode, mottaker og innhold. Antall observasjoner og kollisjoner i perioden lagres. En registrert oversendelse kan ikke endres eller slettes. Serveren stopper forsøket.
- BSL E 4-1 § 10 er satt til «Støttet».

## Data

- Nytt felt `atsInf` på nye innførsler i viltloggen. Eldre innførsler endres ikke.
- Ny liste `wildSent`. Ingen data slettes eller endres.

## Tester

- `test/tilgang.php`: en oversendelse kan ikke endres eller slettes, heller ikke av Safety Manager.
- `test/nett.js`: underretning, eksport og oversendelse på BSL-plass.
