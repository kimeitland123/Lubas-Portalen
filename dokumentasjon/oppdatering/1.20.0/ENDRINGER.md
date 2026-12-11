# LuBaS 1.20.0: endringer

Gjennomgang av regelverket (Liam 11.12.2026).

## Resultat av gjennomgangen

| Regelverk | Kontroll | Resultat |
|---|---|---|
| EASA | Alle utdrag mot EAR-filen (mars 2026), alle henvisninger, hyppighet mot AMC/GM, alle ADR.OR- og ADR.OPS-punkter i kravregisteret | Stemmer |
| Militære plasser | Alle 24 punkter mot FOR-2025-11-25-2328, ordrett | Stemmer. § 15 og retningslinjene i § 16 viser til fagmyndighetens krav og er bevisst ikke med (beslutning 11.12.2026) |
| Luftforsvarets bestemmelser | Søk i alt innhold og all kode | Ingenting funnet |
| Profiler | BSL sammen med EASA, myndighet per profil | Stemmer. Serveren stopper BSL sammen med EASA |
| BSL | Kravteksten mot ordrett tekst fra Lovdata | Kravtekstene er korte sammendrag, men portalen kalte dem ordrette. Rettet, se under |
| Rollekombinasjoner | Status | Regelen om Safety Manager og drift (forskriften § 6) sto «til godkjenning». Godkjent av systemeier |

Status i kravregistrene («dekning») er fra 1.4.0 og ikke oppdatert. Det tas i gjennomgangen av sporbarhet.

## Endringer

- Hvert BSL-punkt får den ordrette teksten fra forskriften ved siden av sammendraget, under «Ordrett tekst». 159 av 199 punkter. De andre gjelder hele kapitler, vedlegg, retningslinjer eller flere forskrifter samlet, og viser henvisningen. Teksten hentes av `innhold/bsl_ordrett.py` fra filene merket «ordrett» i BSL-kilder.
- Merknaden i innholdet sier nå at BSL har sammendrag og ordrett tekst.
- Rollekombinasjon rk14 er satt til «Godkjent».

Ingen endring i databasen. Vurderinger mot punktene beholdes, fordi id-ene er de samme.
