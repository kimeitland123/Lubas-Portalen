# Lag ny Driftsadministrator i LuBaS

Bruk dette når ingen Driftsadministrator kommer inn i portalen. Det tar rundt 10 minutter.

Siden lager en ny Driftsadministrator med din e-post. Den viser et midlertidig passord én gang. Første gang du logger inn, skanner du en QR-kode med autentiseringsappen og lager ditt eget passord.

Skriv aldri passord eller nøkkelen i chat, e-post eller dokumenter.

## 1. Lag en nøkkel i config.php

1. Start WinSCP og logg inn på webhotellet.
2. **Høyre side** (webhotellet): gå til hjemmemappen, der du ser `www` og `lpp-app`.
3. Dobbeltklikk mappen `lpp-app`.
4. Høyreklikk filen `config.php` → **Edit**.
5. Finn linjen som begynner med `'oppsett_nokkel'`.
6. Skriv en ny nøkkel mellom de enkle anførselstegnene. Minst 20 tegn, for eksempel fire tilfeldige ord med bindestrek. Bruk ikke en nøkkel du har brukt før.
   Slik ser linjen ut, med din egen nøkkel: `'oppsett_nokkel' => 'fire-ord-med-bindestrek',`
7. Lagre med **Ctrl + S**. Lukk vinduet.
8. Vent ett minutt. Serveren bruker litt tid på å lese den nye nøkkelen.

## 2. Last opp siden

1. Pakk ut `LuBaS-ny-master-admin.zip` på PC-en.
2. **Venstre side** (PC-en): gå inn i mappen `LuBaS-ny-master-admin`.
3. **Høyre side** (webhotellet): gå til hjemmemappen. Dobbeltklikk `www`, deretter `intern`. Du ser blant annet `index.php` og `api.php`.
4. Dra filen `nullstill-admin.php` fra venstre til høyre. Trykk **OK**.

## 3. Lag Driftsadministrator

1. Åpne nettleseren og gå til `https://eitlandgruppen.no/intern/nullstill-admin.php`.
2. **Oppsettnøkkel:** skriv nøkkelen fra trinn 1.
3. **E-post:** din e-postadresse. Den blir innloggingen din.
4. **Navnet ditt.**
5. Trykk **Lag ny innlogging**.
6. Siden viser et **midlertidig passord**. Det vises bare denne ene gangen. Skriv det ned på papir.

Står det «E-postadressen tilhører en bruker som ikke er Driftsadministrator», bruk en annen e-postadresse.

## 4. Rydd opp med en gang

1. I WinSCP, **høyre side**, i `www/intern`: høyreklikk `nullstill-admin.php` → **Delete** → **OK**.
2. Gå tilbake til `lpp-app`. Høyreklikk `config.php` → **Edit**.
3. Gjør nøkkelen tom: `'oppsett_nokkel' => '',`
4. Lagre med **Ctrl + S**.

Nøkkelen virker uansett bare én gang på siden.

## 5. Logg inn

1. Gå til `https://eitlandgruppen.no/intern/`.
2. Skriv e-posten og det midlertidige passordet. Trykk **Logg inn**.
3. Åpne autentiseringsappen på telefonen (for eksempel Microsoft Authenticator). Legg til en konto og skann QR-koden på skjermen.
4. Skriv den sekssifrede koden fra appen. Trykk **Bekreft kode**.
5. Lag ditt eget passord, minst 12 tegn.

Nå er du inne som Driftsadministrator. Lag gjerne en reserve-Driftsadministrator med en annen e-postadresse: **Driftsadministrator** → **Brukere** → **Ny bruker**.

## Hvis noe ikke virker

| Du ser | Gjør dette |
|---|---|
| «Siden er sperret» | Nøkkelen i config.php er tom eller kortere enn 20 tegn. Gjør trinn 1 og vent ett minutt. |
| «Feil oppsettnøkkel» | Skriv nøkkelen nøyaktig som i config.php. Har du nettopp endret den, vent ett minutt. |
| «Denne nøkkelen er allerede brukt» | Lag en ny nøkkel i config.php (trinn 1), vent ett minutt og prøv igjen. |
| «Noe gikk galt mot databasen» | Sjekk at `db_user` og `db_pass` i config.php stemmer med kontrollpanelet hos Domeneshop. |
| Feilmelding 404 | Filen ligger ikke i `www/intern`. Gjør trinn 2 på nytt. |
