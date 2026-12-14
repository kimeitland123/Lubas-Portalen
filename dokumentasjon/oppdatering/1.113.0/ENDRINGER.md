# LuBaS 1.113.0: endringer

Mål: rettinger fra gjennomgangen av hele LuBaS 14.12.2026. Ingen nye tabeller og ingen migrasjon. Ingen data endres eller slettes.

## Innhold

- **Tidligere militære punkter.** Listen over punkter fra 1.3.0 som ikke finnes lenger (kravTidligere), hadde navn, nummer og tekst fra Luftforsvarets bestemmelser for 93 militære punkter. Listen sendes til nettleseren etter innlogging. Nå står punktene som «Tidligere militært punkt» med teksten «Tatt ut 11.12.2026». Id-ene er de samme, så vurderinger mot punktene vises fortsatt. Beslutning fra Liam 11.12.2026: LuBaS har ikke innhold fra Luftforsvarets bestemmelser. Endret i `innhold/lag_innhold.py`, og `kilde/innhold.json` er laget på nytt.
- **ADR.OPS.B.025.** Rollen «Ferdsel på flyoperative flater» på EASA-plass viste til ADR.OPS.B.025, som ikke finnes i EAR-filen (mars 2026). Nå: ADR.OPS.B.024 og ADR.OPS.B.027 (Operation of vehicles).

## Tester

- Fasiten for regelverksprofilen (`test/fasit/profil-1.4.0.json`) er laget på nytt. Eneste forskjell er henvisningen over, på åtte profiler.
- `test/kjor-tester.sh` kjører byggeskriptet først når `server/app/innhold/veiledninger.json` mangler. Før stoppet tilgangstesten etter de første linjene på en fersk kopi av koden, og bare en tredel av tilgangstestene ble kjørt.

## Kontroll

- Hele testpakken med nettlesertestene (LPP_NETTLESER=1) er grønn.
- Alle EASA-henvisninger i innholdet og koden finnes i EAR-filen.
