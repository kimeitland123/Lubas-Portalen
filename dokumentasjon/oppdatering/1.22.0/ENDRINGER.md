# LuBaS 1.22.0: endringer

Gjennomgang av personvern (Liam 11.12.2026). Kunden er behandlingsansvarlig, Eitland Gruppen er databehandler.

## Resultat av gjennomgangen

| Kontroll | Resultat |
|---|---|
| Hvem ser hvem som meldte en konfidensiell sak | Stemmer for lesing. **Feil funnet ved skriving:** en vanlig bruker kunne sende en sak med samme nummer som en eksisterende sak og gjøre seg selv til rapportør. Da så hen saken som sin egen. Rettet, se under |
| Navn og e-post til kollegaer | Brukere ser navn og e-post til kollegaer på samme plass. Ingen andre plasser. Beholdes |
| Master Admin | Ser kontoer og logg, ikke innholdet på plassene. Stemmer |
| Innsyn | «Last ned mine data» manglet sakene der brukeren er nevnt. Innsyn for én person på forespørsel manglet |
| Sletting | Sletting av bruker lot navnet bli stående i sakene. Anonymisering manglet |
| Oppbevaringstid | Ikke fastsatt. Forslag til godkjenning hos systemeier |

## Endringer

- **Feilretting (tilgang).** Rapportøren på en konfidensiell sak settes bare når saken er ny, er brukerens egen, eller når Safety Manager gjør det. Test lagt til.
- **Hent personopplysninger.** Safety Manager henter alt om én person på egne plasser (konto, saker, dokumenter, samsvar, journal). Master Admin får konto, tilgang og logg, men aldri innhold fra plassene. Passord og tofaktor er aldri med. Står i loggen.
- **Last ned mine data** tar med postene på egne plasser der brukeren er nevnt, slik brukeren selv ser dem.
- **Anonymiser.** For en deaktivert bruker. Krever at man skriver ANONYMISER. Det tas sikkerhetskopi først. Navn og e-post byttes ut med «Tidligere ansatt» i SMS (også fortrolige felt og den gamle kopien fra før 1.16.0), dokumentasjon, samsvar, delte meldinger og tilbakemeldinger. Kontoen mister navn, e-post, telefon, passord, tofaktor og all tilgang. Id-en blir stående, så historikken henger sammen. Journalen og loggen kan ikke endres og er urørt. Vinduet minner om ADR.OR.D.035(d)(5) og (7): opplæring og kjøretillatelser skal kunne knyttes til personen i minst fire år etter at arbeidsforholdet sluttet.
- **Ny fil:** `dokumentasjon/PERSONVERN.md`, beskrivelse av personopplysningene for databehandleravtalen.

Ingen endring i databasen. Ingen data slettes ved oppdateringen. Anonymisering gjøres bare når kunden ber om det.

## Ikke med ennå

Oppbevaringstid og automatisk varsel eller sletting når tiden er ute. Forslaget ligger til godkjenning hos systemeier.
