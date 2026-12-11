-- Migrasjon 8 (LuBaS 1.13.0): ledelsesfunksjonen landingsplassoperativ sjef (LPOS, opsjef) er tatt ut (Liam 11.12.2026).
-- Aktive LPOS-roller får til-dato i går. Ingenting slettes, så historikken står. Saker uten avdeling går til Safety Manager.
UPDATE roller SET til = DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 1 DAY), '%Y-%m-%d') WHERE funksjon = 'opsjef' AND (til IS NULL OR til = '' OR til >= DATE_FORMAT(CURDATE(), '%Y-%m-%d'))
