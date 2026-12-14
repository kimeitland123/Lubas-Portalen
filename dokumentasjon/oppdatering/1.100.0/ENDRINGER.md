# LuBaS 1.100.0: endringer

Veiledningene er gått gjennom og skrevet om etter 1.99.1 (Liam 14.12.2026). Alt i 1.99.1 er med.

## Veiledningene

- **Ni veiledninger:** bruker, bruker på engelsk, LuBaS APP, avdelingsleder, Safety Manager og landingsplassjef, ansvarlig leder og leder for samsvarsovervåking (ny), lesetilgang (ny), oppsett av ny plass, og Master Admin.
- **Oppdatert innhold:** Meld fra slik det er i 1.99.1, saksflyten med klassifisering parallelt med tiltak, lukking etter øverste leder per profil, «Venter på deg», hurtigsøket, sjekkpunkter i kontroller, Min profil, måling av sikkerhetskultur, appen med Heli-utgaven, kontrollfanene for EASA og BSL, samsvarsovervåking og Til myndigheten på alle plasser, administrator ved oppstart, oppstartsskjema og sertifikatet på EASA-plass.
- **Oppsett av ny plass** har kolonne for BSL. Rollene følger regnearket: flyplassjef (funksjonen landingsplassjef) og ansvarlig leder på BSL, leder for samsvarsovervåking bare på EASA.

## Rolle og profil avgjøres på serveren

- Veiledningene er flyttet ut av portalsiden. Serveren gir hver bruker bare veiledningene rollen har, og bare kapitler og avsnitt som gjelder profilen til plassene brukeren er knyttet til (`Veiledning::hent`, funksjonen `veiledning`).
- Lesetilgang får veiledningene for lesetilgang og appen. Master Admin får alle.
- Siden uten innlogging har ingen veiledninger.

## Søk

- Søkefelt øverst i veiledningen i portalen og under **Mer** → **Veiledning** i appen. Alle ordene må finnes. Treff i overskriften kommer først. Et trykk åpner kapitlet.

## Opplæringsvideo per kapittel

- Hvert kapittel har en fast nøkkel. Samme nøkkel betyr samme tema i alle veiledningene.
- En video legges i `lpp-app/video/<nøkkel>.mp4`. Da vises **Se opplæringsvideo** under kapitlet. Uten fil vises ingen knapp.
- Videoen hentes med funksjonen `veiledningVideo` (POST med CSRF). Serveren sender den bare til innloggede brukere som har kapitlet i sine veiledninger.
- Mappen er ikke med i pakken, og videoene blir liggende ved oppdatering.

## Data

Ingen nye felt, ingen migrasjon. Ingen data slettes.
