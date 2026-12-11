# Oppdater til LuBaS 1.4.0

Dette tar rundt 15 minutter. Pakken har med alt siden 1.0.0, som ligger på serveren nå. Last opp bare denne. Pakken for 1.3.0 trengs ikke.

**Ikke rør** `config.php`, `oppsett.php`, `.htaccess` eller mappen `data`. De er ikke med i pakken.

## Del 1: Last opp med WinSCP

1. Pakk ut `LuBaS-1.4.0-oppdatering.zip` på PC-en. Bruk mappen `ny`.
2. Logg inn på webhotellet i WinSCP som før.
3. Gå til `lpp-app` på begge sider (venstre: `ny/lpp-app`).
4. Dra mappene `migrasjoner` og `innhold` over. Trykk **Ja til alle** hvis WinSCP spør.
5. Dra mappene `lib` og `cli` over. Trykk **Ja til alle** for å overskrive.
6. Dra `bootstrap.php` og `schema.sql` over. Overskriv.
7. Gå til `www/intern` på serveren og `ny/intern` på PC-en. Dra `api.php` og `index.php` over. Overskriv.
8. Tilbake i `lpp-app`: dra `klient.json` over. Overskriv.
9. Merk `portal.csp` og `portal.html` (Ctrl + klikk). Dra dem over samtidig. Overskriv.

## Del 2: Sjekk at oppdateringen virker

1. Gå til https://eitlandgruppen.no/intern/ og trykk Ctrl+F5.
2. Logg inn. Nederst i menyen står det **LuBaS 1.4.0 (testfase)**.
3. I WinSCP finnes en ny fil i `lpp-app/data/sikkerhetskopi` med navn som slutter på `for-oppdatering.json`. Det er kopien serveren tok før databasen ble endret.
4. Master Admin → Logg viser linjer om migrering. Databaseversjonen er nå 4.

Står det «Portalen oppdateres» i mer enn et par minutter, last siden på nytt. Står det «sikkerhetskopien feilet», er ingenting endret. Si fra til meg.

## Del 3: Se over det militære innholdet

Militære plasser følger nå bare forskrift om militære landingsplasser. Ingenting er slettet.

1. Åpne SMS på en militær plass.
2. Roller, kontroller, fora og farer fra før står som plassens egne, merket **Lokal · fra før 1.4.0**. Safety Manager bestemmer hva som skal brukes videre.
3. Brukte plassen en annen risikomatrise enn ICAO, beholdes den som plassens egen. **Bytt til ICAO-matrisen** under Risiko → Matrise setter standarden.
4. Hyppigheten for ledelsens gjennomgang og ferdighetssjekk settes lokalt.
5. Under Samsvarsovervåking står vurderinger mot de gamle punktene under **Vurderinger fra tidligere register**.

## Del 4: Fyll ut plassprofilen

1. Gå til **Landingsplassregister** og trykk **Endre** på hver plass.
2. Fyll ut **Plassprofil (ICAO)**: plasstype, kodetall og kodebokstav (eller D-verdi og FATO/TLOF), flygeregler, drift, brann- og redningskategori og baner med innflyging.
3. EASA-plass: ta bort kryssene for lavsikt, vinterbane og forplasstjeneste hvis plassen ikke har dem. Da forsvinner de kravene fra kravregisteret. Plasser fra før har kryssene på.
4. BSL-plass: legg inn utløpsdato for konsesjon og godkjenning. Fristene for fornyelse vises da i Samsvarsovervåking og i kalenderen.
5. Trykk **Lagre landingsplass**.

## Del 5: Slett testdataene

Gjør dette før dere legger inn ekte data. Det kan bare gjøres én gang. Se del 3 i veiledningen for 1.3.0, eller **Sikkerhetskopi og lagring** → **Testdata fra testfasen**.

## Ta vare på dette

- **Mappen `lpp-app/data/nokler`** lages første gang noen melder anonymt. Ta en kopi av mappen til et trygt sted.
- **Mappen `lpp-app/innhold`** har reglene for rollekombinasjoner. Den var ikke med i pakken for 1.3.0. Nå er den med.

## Veien tilbake

**Gå ikke tilbake etter at en BSL-plass er opprettet.** Eldre versjoner viser plassen uten innhold (aldri som militær).

Mappen `tilbake` har de samme filene fra versjon 1.0.0. Last dem opp i samme rekkefølge (del 1, trinn 5 til 9). Mappene `migrasjoner` og `innhold` kan bli liggende. Databasen er bare utvidet, så den forrige versjonen virker med den.

Går du tilbake, vises det militære innholdet fra 1.0.0 igjen. Det som er lagt inn i 1.4.0, beholdes i databasen.
