# Oppdater til LuBaS 1.5.0

Dette tar rundt 15 minutter. Serveren må ha 1.4.0 før du starter.

**Ikke rør** `config.php`, `oppsett.php`, `.htaccess` eller mappen `data`. De er ikke med i pakken.

## Del 1: Last opp med WinSCP

1. Pakk ut `LuBaS-1.5.0-oppdatering.zip` på PC-en. Bruk mappen `ny`.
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
2. Logg inn. Nederst i menyen står det **LuBaS 1.5.0 (testfase)**.
3. I `lpp-app/data/sikkerhetskopi` finnes en ny fil som slutter på `for-oppdatering.json`.
4. Master Admin → Logg viser at migrasjon 5 er kjørt. Databaseversjonen er nå 5.

## Del 3: Kunder

1. Gå til **Landingsplassregister**. Nederst står **Kunder** med «Kunde 1».
2. Trykk **Endre**. Gi kunden riktig navn, og fyll ut avtale, databehandleravtale og kontaktperson. Trykk **Lagre kunde**.
3. Har dere flere kunder, trykk **Legg til kunde**. Flytt plassene med **Endre** på plassen. Da må du fylle ut hvem som bestilte det.

## Del 4: Se over rollene

Rollene fra før gjelder nå hver plass personen har tilgang til.

1. Gå til **Brukere**.
2. Se på hver person i ledelsen. Under hver landingsplass står funksjonene personen har der.
3. Ta bort roller personen ikke skal ha på en plass. Legg til en ny rolle med henvisning til dokumentet den er utpekt i.
4. Trykk **Lagre**.

## Veien tilbake

Mappen `tilbake` har filene fra 1.4.0. Last dem opp i samme rekkefølge (del 1, trinn 5 til 9). Mappene `migrasjoner` og `innhold` blir liggende. Databasen er bare utvidet.

Vær klar over dette hvis du går tilbake:

- 1.4.0 kjenner ikke roller per plass. En person som har en rolle på én plass, får den på alle plassene sine.
- Endrer noen brukere i 1.4.0, oppdateres ikke rolletabellen. Gå gjennom rollene igjen når 1.5.0 legges inn på nytt.
- Kundene og bestillingene står i databasen, men vises ikke.
