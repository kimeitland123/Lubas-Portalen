-- Utløsere som hindrer endring og sletting i journal og logg. Kjøres av cli/installer.php, ett utsagn om gangen (skillelinjene under).
-- Krever TRIGGER-rettighet. Mangler den, skriver installer.php en advarsel; PHP-laget hindrer likevel endring og sletting.
DROP TRIGGER IF EXISTS journal_ingen_endring
-- ;;
CREATE TRIGGER journal_ingen_endring BEFORE UPDATE ON journal FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Journalen kan ikke endres'
-- ;;
DROP TRIGGER IF EXISTS journal_ingen_sletting
-- ;;
CREATE TRIGGER journal_ingen_sletting BEFORE DELETE ON journal FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Journalen kan ikke slettes'
-- ;;
DROP TRIGGER IF EXISTS logg_ingen_endring
-- ;;
CREATE TRIGGER logg_ingen_endring BEFORE UPDATE ON logg FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Loggen kan ikke endres'
-- ;;
DROP TRIGGER IF EXISTS logg_ingen_sletting
-- ;;
CREATE TRIGGER logg_ingen_sletting BEFORE DELETE ON logg FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Loggen kan ikke slettes'
