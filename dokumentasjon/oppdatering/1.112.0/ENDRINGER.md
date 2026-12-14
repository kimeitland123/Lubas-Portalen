# LuBaS 1.112.0 – regelverksrollene får egne funksjoner

Dato: 14.12.2026. Bygger på rollemodellen i 1.111.0.

## Beslutninger (Liam 14.12.2026)

- Rollene som er nevnt i regelverket, har de funksjonene de er ansvarlige for.
- Leder for operative tjenester (Operational Services Manager), leder for vedlikehold (Maintenance Manager) og opplæringsleder (Training Manager) blir egne roller på EASA-plasser. OSM og MM er to adskilte roller.
- Leder for plasstjenesten, leder for elektrotjenesten og leder for brann og redning blir roller på BSL-plasser. På EASA-plasser kan de velges som plassens egne roller, uten BSL-henvisning.

## Endringer

| Rolle | Funksjon | Profil | Meny i SMS | Ser alle saker | Endrer status for plassen |
|---|---|---|---|---|---|
| Leder for operative tjenester | `ops` | EASA | Oversikt, kalender, sikkerhetsbilde, saker, risiko, endringer, kontroller, arbeid, journal, møter, rapporter | Ja | Ja |
| Leder for vedlikehold | `mnt` | EASA | Som over | Ja | Ja |
| Opplæringsleder | `trm` | EASA | Oversikt, kalender, organisasjon og kompetanse, rapporter | Nei | Nei |
| Leder for plasstjenesten | `lpt` | BSL, valgfri på EASA | Oversikt, kalender, saker, kontroller, arbeid, journal, organisasjon | Nei | Ja |
| Leder for elektrotjenesten | `el` | BSL, valgfri på EASA | Som over | Nei | Ja |
| Leder for brann og redning | `lbr` | BSL, valgfri på EASA | Som over | Nei | Ja |

- Serveren stopper en rolle som ikke passer profilen (brukeradmin).
- Den som har rollen som funksjon, eller er stedfortreder for den, har oppgavene til rollen (`r:c-ops` osv.). Samme regel i `Innsyn::meg` på serveren og `holdersOf` i SMS og appen.
- Rollekombinasjonene (`FUNC_ROLLE`) gjelder også for de nye rollene.
- Opplæringslederen endrer oppsettet for opplæringen og lager lokale opplæringer sammen med Safety Manager. Opplæringer kan rettes mot hver av de nye rollene.
- Tilsynsmappen og Organisasjon → Oversikt viser de nye rollene.

## Steg 2: Full SMS-meny og «Se alle saker» fases ut

- Serveren gir ikke Full SMS-meny på nytt og lar den ikke forlenges. Den kan kortes ned eller tas bort (`Brukeradmin::endre`).
- Serveren legger ikke til nye personer i «Se alle saker». De som står der, kan tas bort (`Sms::ingenNySeAlle`).
- Under Brukere viser portalen hvem som fortsatt har Full SMS-meny, med knappen «Fjern Full SMS-meny» på raden.
- I SMS viser Organisasjon bare dem som fortsatt har «Se alle saker», med en knapp for å fjerne tilgangen.
- De som har tilgangen i dag, beholder den til Administrator har gitt dem en rolle og fjernet den.

## Data

Ingen migrering. Ingen data endres eller slettes. Særskilt ansvar i avdelingene virker som før.

## Tester

- `test/tilgang.php`: profilen styrer de nye rollene. Full SMS-meny og «Se alle saker» gis ikke på nytt, men kan tas bort.
- `test/opplaering.php`: opplæringslederen styrer opplæringen. Innsyn og oppgaver for de nye rollene.
- `test/nett.js`: menyen for leder for operative tjenester og opplæringsleder.
