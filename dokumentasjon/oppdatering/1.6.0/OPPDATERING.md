# Oppdater til LuBaS 1.6.0

Dette tar rundt 10 minutter. Serveren må ha 1.5.0 før du starter.

**Ikke rør** `config.php`, `oppsett.php`, `.htaccess` eller mappen `data`. De er ikke med i pakken.

## Del 1: Last opp med WinSCP

1. Pakk ut `LuBaS-1.6.0-oppdatering.zip` på PC-en. Bruk mappen `ny`.
2. Gå til `lpp-app` på begge sider (venstre: `ny/lpp-app`).
3. Dra mappene `migrasjoner` og `innhold` over. Trykk **Ja til alle**.
4. Dra mappene `lib` og `cli` over. Trykk **Ja til alle**.
5. Dra `bootstrap.php` og `schema.sql` over. Overskriv.
6. Gå til `www/intern` på serveren og `ny/intern` på PC-en. Dra `api.php` og `index.php` over. Overskriv.
7. Tilbake i `lpp-app`: dra `klient.json` over. Overskriv.
8. Merk `portal.csp` og `portal.html`. Dra dem over samtidig. Overskriv.

## Del 2: Sjekk at oppdateringen virker

1. Gå til https://eitlandgruppen.no/intern/ og trykk Ctrl+F5.
2. Logg inn. Nederst i menyen står det **LuBaS 1.6.0 (testfase)**.

## Del 3: Legg inn akseptkriteriene på hver plass

Til dette er gjort, kan ingen risikovurdering sendes til akseptanse.

1. Logg inn som Safety Manager eller en annen i ledelsen.
2. Åpne SMS → Risiko → Matrise.
3. Under **Akseptkriterier**: skriv hvor i manualen kriteriene står, og begrunnelsen.
4. For hvert nivå: kryss av hvem som kan akseptere. Står det for eksempel «avdelingsleder» i manualen, lag rollen under Avdelinger og roller først.
5. Trykk **Lagre akseptkriteriene**.

## Veien tilbake

Mappen `tilbake` har filene fra 1.5.0. Last dem opp i samme rekkefølge. Databasen er ikke endret.

Går du tilbake, sjekker ikke serveren lenger hvem som aksepterer. Akseptkriteriene blir liggende i registeret.
