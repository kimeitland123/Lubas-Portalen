# LuBaS 1.81.0: endringer

Grunnlag: BSL E 4-3 (forskrift om elektrotjeneste) § 6 (1)–(3), § 8 (1) og (4), § 9, § 11 og vedlegg 1 nr. 1, 2 og 5–7.

## Lysstatus på BSL-plass

- **Hvor:** SMS → Sikring → Lysstatus. Plasser med nasjonal godkjenning (BSL). Fanen fra 1.71.0 for EASA er uendret.
- Operasjonene følger vedlegg 1: stor flyplass når flyging pågår (nr. 1), start med rullebanesikt under 550 m (nr. 2) og presisjonsrullebane kategori II eller III (nr. 5).
- Kravene er 85 % for innflygings-, terskel-, kant- og endelys på stor flyplass, 95 % og 75 % ved start i lav sikt, og kravene i nr. 5 for kategori II og III. To lys ved siden av hverandre som ikke virker, gir avvik, med unntaket for tverrekke og barett.
- Stoppskranker og senterlinjelys på taksebane følger nr. 6 og 7.
- Avvik gir oppgave om å utbedre og eventuelt sette anlegget ut av drift (§ 6 (1) c og § 8 (1)), og rapportere etter § 9.
- Ingen EASA-henvisninger vises på BSL-plassen.
- Navnene på stoppskranke og senterlinjelys på taksebane er gjort nøytrale («lav sikt»), fordi grensen er 550 m i EASA og 400 m i BSL.
- BSL E 4-3 § 6 (1)–(2) og § 11 med vedlegg 1 er satt til «Støttet».

## Data

Samme `lightCfg` og `lightChk` som for EASA, med ny operasjon `big`. Ingen migrering. Ingen data endres eller slettes.
