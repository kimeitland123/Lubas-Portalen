# LuBaS 1.84.0: endringer

Grunnlag: BSL E 4-2 (forskrift om plasstjeneste) § 5 (2), § 6, § 7 (1), § 8, § 10, § 11 og § 13, med veiledningen til § 6 og § 7 (1).

## Sjekkpunkter i kontroller

- **Hvor:** SMS → Sikring → Kontroller. Alle profiler.
- En kontroll kan ha sjekkpunkter. Sentrale punkter kommer fra innholdet for regelverket, og landingsplassen kan legge til egne punkter under kontrollen (ett per linje).
- Ved gjennomføring vurderes hvert punkt: «I orden», «Avvik» eller «Ikke aktuelt». Alle punkter må vurderes.
- Avvik på et punkt setter resultatet til avvik. Punktene skrives i merknaden, og avviket blir en sak som før.
- Vurderingen per punkt lagres på gjennomføringen.

## Inspeksjon av ferdselsområdet på BSL-plass

- Kontrollen «Rutinemessig inspeksjon av ferdselsområdet og tilstøtende områder» har fått ti punkter: løse gjenstander, jevnhet og vann, forurensninger, sikkerhetsområdene, hinderfrihet, skilt og merking, oppstillingsplattformer, fugler og dyr, arbeid og stengte områder, og rapportering til lufttrafikktjenesten eller flyplassjefen.
- BSL E 4-2 § 5 (2) og § 6 (1)–(3) og (5) er satt til «Støttet».

## Data

Nytt sentralt felt `points` og nytt lokalt felt `localPts` på kontroller. Nytt felt `pts` på gjennomføringer. Egne punkter beholdes når innholdet oppdateres. Ingen migrering. Ingen data endres eller slettes.
