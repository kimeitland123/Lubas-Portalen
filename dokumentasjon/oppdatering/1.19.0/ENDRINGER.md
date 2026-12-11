# LuBaS 1.19.0: endringer

Tilgang i dokumentasjonen på serveren (Liam 11.12.2026). Skjermbildet hadde reglene fra før, men serveren sjekket dem ikke. Nå gjør den det (`Dokumenttilgang` i `server/app/lib/dokumenter.php`).

## Skriving

| Hvem | Kan |
|---|---|
| Safety Manager (også som stedfortreder i perioden) og Full SMS-meny | Lage, endre, trekke tilbake og slette alle dokumenter |
| Avdelingsleder (eller stedfortreder for avdelingen) | Lage og endre dokumenter i egen avdeling. Ikke flytte dem ut av avdelingen |
| Landingsplassjef eller Safety Manager | Godkjenne eller avvise versjoner. Flyplasshåndbok, AIP, SOF, sikkerhetspolicy og beredskapsplan godkjennes av landingsplassjefen (Safety Manager når ingen er landingsplassjef) |
| Alle andre med skrivetilgang | Registrere at de selv har lest gjeldende versjon |

Fast for alle:

- En ny versjon lastes opp «til godkjenning». Bare den som selv kan godkjenne, og når ingen andre kan, får den godkjent med en gang (som før i skjermbildet).
- Den som lastet opp en versjon, godkjenner den ikke selv når noen andre kan (firøyneprinsippet).
- Godkjenning og avvisning står i eget navn.
- Versjoner som er lastet opp, endres eller slettes ikke. Et utkast som erstattes av et nytt, merkes «Erstattet».
- «Lest og forstått» kan bare registreres for seg selv, og bare på godkjente versjoner.

Brytes en regel, lagres ingenting. Brukeren får beskjed, og forsøket logges som `adm.nektet`.

## Lesing

Versjoner som ikke er godkjent (til godkjenning, avvist, erstattet), sendes bare til dem som kan endre eller godkjenne dokumentet. Det samme gjelder filene i dem (`fileGet`). Et dokument uten godkjent versjon vises ikke for andre. Når en vanlig bruker lagrer «lest og forstått», beholder serveren versjonene brukeren ikke fikk se.

## Skjermbildet

Knappene var allerede skjult for dem som ikke kan bruke dem. Stedfortreder regnes nå bare i perioden, som på serveren.

Ingen endring i databasen.
