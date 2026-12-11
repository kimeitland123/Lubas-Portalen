-- Migrasjon 9 (LuBaS 1.15.0): tofaktornøkkelen lagres kryptert. Kolonnen gjøres lengre, så den krypterte nøkkelen får plass.
-- Selve krypteringen av nøklene som finnes, gjøres i PHP-filen med samme nummer. Ingen data slettes.
ALTER TABLE brukere MODIFY totp_secret VARCHAR(255) NULL
