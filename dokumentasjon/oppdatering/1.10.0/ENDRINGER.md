# LuBaS 1.10.0: endringer

Brukerflaten før piloten. Beslutningene står i prosjektgrunnlaget, avsnitt 2a og 2b, og i beslutningene fra Liam 11.12.2026.

| Punkt | Hva | Hvor |
|---|---|---|
| Liam 11.12 | Bytt landingsplass i venstremenyen der navnet på plassen står. Listen viser bare plassene brukeren har tilgang til. Serveren sjekker tilgangen som før | `kilde/portal.js`, `kilde/portal-hode-og-veiledninger.html` |
| Liam 11.12 | Flatene følger mobilskissen: lys bakgrunn, hvite kort med tynn kant, ingen fargede panelhoder. Erstatter fargene fra Design D (4.11.2026) | `kilde/portal-hode-og-veiledninger.html`, `kilde/sms.html` |
| Liam 11.12 | Tilpass startsiden. Status og «Venter på deg» vises alltid. Brukeren slår av og på og flytter vær, kalender (14 dager), mine meldinger, siste inspeksjon og ledelsens tall. Ledelsens tall vises bare for ledelsen. Lagres per bruker på serveren. Serveren godtar bare kjente felt | `kilde/sms.html`, `kilde/portal.js`, `lib/sikkerhet.php` (Startside), `lib/api.php` |
| D2 | «Meld fra» på mobil: egen side, store felt, «Vis flere felt», bilder fra kameraet (høyst 3, forminsket), utkast som lagres mens brukeren skriver (14 dager, bare i nettleseren) | `kilde/sms.html`, `kilde/portal.js` |
| D3 | Én linje øverst på mobil med menyknapp, kompakt status og fast «Meld fra»-knapp nederst | `kilde/sms.html`, `kilde/portal.js` |
| D2 | Skjemaet for «Meld fra» og brukerveiledningen finnes på engelsk. Det som lagres, er på norsk | `kilde/sms.html`, `kilde/portal-hode-og-veiledninger.html` |
| K15 | E-post dagen før en frist. E-posten har ikke innhold fra saken. Brukeren slår den av selv nederst i menyen | `lib/sikkerhet.php` (Fristvarsel), `cli/fristvarsel.php` |
| K12 | Les inn farer, tiltak, funn, avvik og kompetanse fra CSV med forhåndsvisning, og en dokumentliste til dokumentasjonen | `kilde/sms.html`, `kilde/portal.js` |
| BSL | Fem nye punkter i BSL-kravregisteret fra BSL A 1-3 (FOR-2016-07-01-868) § 1, 2, 6, 7 og 8, med ordrett tekst fra Lovdata. § 2 (helikopterdekk) er «Utenfor portalen». Status «Til godkjenning» hos systemeier. K19 er rettet: A 1-3 blir i LuBaS, og merknadene om A 1-3 vises igjen | `innhold/lag_innhold.py`, `kilde/innhold.json` (fra `LPP-web-bsl-kravregister.csv`) |
| Feil | Nedlasting av maler feilet på grunn av en udefinert variabel | `kilde/sms.html` |

Migrasjon `007-fristvarsel.sql` legger til kolonnene `brukere.varsel_epost`, `brukere.varsel_sendt` og `brukere.startoppsett`. Den sletter ingenting.

## Tester

`test/tilgang.php`: e-post før frist av og på, fristvarselet fra cron, startsiden (lagres, følger brukeren, ukjent felt, dobbelt felt og feil format avvises). `test/nett.js`: menyen på mobil er én linje og åpnes med menyknappen, og startsiden har «Tilpass startsiden». Tid til «Meld fra» på mobil er fortsatt 3,2 sekunder.
