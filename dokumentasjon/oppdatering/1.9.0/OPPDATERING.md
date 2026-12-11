# Oppdater til LuBaS 1.9.0

Del 1 og 2 tar rundt 10 minutter. Del 3 og 4 kan du gjøre senere. Portalen virker som før til de er gjort.

**Ikke rør** `oppsett.php`, `.htaccess` eller mappen `data`. `config.php` endrer du bare i del 3 og 4.

## Del 1: Last opp med WinSCP

1. Pakk ut `LuBaS-1.9.0-oppdatering.zip` på PC-en. Bruk mappen `ny`.
2. Gå til `lpp-app` på begge sider (venstre: `ny/lpp-app`).
3. Dra mappene `migrasjoner`, `innhold`, `lib` og `cli` over. Trykk **Ja til alle**.
4. Dra `bootstrap.php`, `schema.sql` og `config.example.php` over. Overskriv.
5. Gå til `www/intern` på serveren og `ny/intern` på PC-en. Dra `api.php` og `index.php` over. Overskriv.
6. Tilbake i `lpp-app`: dra `klient.json` over. Overskriv. Merk så `portal.csp` og `portal.html`, og dra dem over samtidig.

## Del 2: Sjekk at oppdateringen virker

1. Åpne portalen og trykk Ctrl+F5. Logg inn. Nederst i menyen står det **LuBaS 1.9.0 (testfase)**.
2. Gå til **Sikkerhetskopi og lagring**. Trykk **Sjekk loggen**. Svaret skal være «Loggen er hel».

## Del 3: E-post fra portalen

1. Hos Domeneshop: lag e-postkontoen `lubas@eitlandgruppen.no` under E-post. Velg et langt passord.
2. Åpne `lpp-app/config.php` i WinSCP. Kopier linjene fra `base_url` til `smtp_from_name` fra `config.example.php` inn før `];` nederst.
3. Fyll inn `smtp_host` (utgående server fra Domeneshops hjelpeartikkel om e-post), `smtp_user` og `smtp_from` (`lubas@eitlandgruppen.no`) og `smtp_pass`. Passordet skriver du bare her.
4. Sett `base_url` til `https://lubas.eitlandgruppen.no`. Lagre.
5. I portalen: trykk **Send testmelding**. Sjekk innboksen og søppelpost.

Så e-posten ikke havner i søppelpost, sjekker du DNS hos Domeneshop under Domener → DNS:
- **SPF:** en TXT-post på `eitlandgruppen.no` med `include:` for Domeneshop. Domeneshop legger den vanligvis inn selv.
- **DKIM:** slå på DKIM for domenet i kontrollpanelet hvis valget finnes, ellers spør Domeneshop.
- **DMARC:** en TXT-post på `_dmarc.eitlandgruppen.no` med `v=DMARC1; p=none; rua=mailto:<din adresse>`. Skjerp til `p=quarantine` når alt virker.

Når SMTP er satt opp, får nye brukere en invitasjon på e-post. Uten SMTP får de midlertidig passord, som før.

## Del 4: Kryptert kopi utenfor webhotellet

1. På din egen PC: `php lag-kopinokkel.php` (fra `ny/lpp-app/cli`). Ta vare på filen `lubas-kopinokkel.txt` på to steder. Den skal aldri på webhotellet.
2. Kopier linjen `backup_public_key` som skriptet viser, inn i `config.php`.
3. Lag en bøtte hos en S3-kompatibel lagring i Norge eller EØS. Fyll inn `offsite_*` i `config.php`.
4. Neste natt lastes kopien opp. Loggen viser `kopi.ekstern`. Uten `offsite_*` blir de tre siste krypterte kopiene liggende i `data/sikkerhetskopi`.
5. Prøv å lese en kopi: `php dekrypter-kopi.php LUBAS-….tar.lubas lubas-kopinokkel.txt`.

## Veien tilbake

Mappen `tilbake` har filene fra 1.8.0. Last dem opp i samme rekkefølge. Tabellen `invitasjoner` og kolonnen `logg.hash` blir liggende og gjør ingen skade. Nye linjer i loggen får ikke hash før du oppdaterer igjen, og kjeden starter da på nytt fra første linje med hash.
