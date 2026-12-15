<?php
/* Oppstartsskjema for nye landingsplasser (Liam 11.12.2026).
   Driftsadministrator laster ned en Excel-mal, landingsplassen fyller den ut, og Driftsadministrator laster den inn igjen.
   LuBaS kontrollerer alt og viser en oversikt. Ingenting lagres før Driftsadministrator trykker «Opprett landingsplass».
   Da lages plassen med profil, personene med tilgang og roller, og avdelingene med ledere (tas i bruk når SMS startes).
   Nye personer får invitasjon på e-post. Uten e-post på serveren vises et midlertidig passord én gang. */
declare(strict_types=1);

/* Enkel ZIP (xlsx er en ZIP-fil med XML). Skriver uten komprimering og leser lagret eller komprimert (deflate).
   Grenser for størrelse og antall filer, så en ødelagt eller ondsinnet fil ikke kan fylle minnet. */
final class Zip {
  const MAKS_FILER = 500;
  public static function lag(array $filer): string {
    $data = ''; $sentral = ''; $n = 0;
    foreach ($filer as $navn => $innhold) {
      $crc = crc32($innhold); $len = strlen($innhold); $off = strlen($data); $nl = strlen($navn);
      $data .= pack('VvvvvvVVVvv', 0x04034b50, 20, 0x0800, 0, 0, 0x21, $crc, $len, $len, $nl, 0) . $navn . $innhold;
      $sentral .= pack('VvvvvvvVVVvvvvvVV', 0x02014b50, 20, 20, 0x0800, 0, 0, 0x21, $crc, $len, $len, $nl, 0, 0, 0, 0, 0, $off) . $navn;
      $n++;
    }
    return $data . $sentral . pack('VvvvvVVv', 0x06054b50, 0, 0, $n, $n, strlen($sentral), strlen($data), 0);
  }
  /* Gir [navn => innhold] for filene i $bare (eller alle). Kaster Feil hvis filen ikke er en gyldig ZIP. */
  public static function les(string $b, int $maks, ?array $bare = null): array {
    $ugyldig = fn() => feil('invalid', 'Filen kan ikke leses. Lagre skjemaet som Excel-arbeidsbok (.xlsx) og prøv igjen.');
    $p = strrpos($b, "PK\x05\x06"); if ($p === false || strlen($b) < $p + 22) $ugyldig();
    $e = unpack('Vsig/vdisk/vcd/vn1/vn/Vsize/Voff/vclen', substr($b, $p, 22));
    if ($e['n'] > self::MAKS_FILER || $e['off'] + $e['size'] > $p) $ugyldig();
    $off = $e['off']; $ut = []; $sum = 0;
    for ($i = 0; $i < $e['n']; $i++) {
      if ($off + 46 > $p) $ugyldig();
      $h = unpack('Vsig/vmade/vneed/vflags/vmetode/vtid/vdato/Vcrc/Vcsize/Vusize/vnlen/vxlen/vclen/vdisk/vint/Vext/Voff', substr($b, $off, 46));
      if ($h['sig'] !== 0x02014b50) $ugyldig();
      $navn = substr($b, $off + 46, $h['nlen']); $off += 46 + $h['nlen'] + $h['xlen'] + $h['clen'];
      if ($bare !== null && !in_array($navn, $bare, true)) continue;
      if ($h['flags'] & 1) feil('invalid', 'Filen er passordbeskyttet. Ta bort passordet og prøv igjen.');
      if ($h['off'] + 30 > strlen($b)) $ugyldig();
      $l = unpack('Vsig/vneed/vflags/vmetode/vtid/vdato/Vcrc/Vcsize/Vusize/vnlen/vxlen', substr($b, $h['off'], 30));
      if ($l['sig'] !== 0x04034b50) $ugyldig();
      $start = $h['off'] + 30 + $l['nlen'] + $l['xlen'];
      if ($start + $h['csize'] > strlen($b)) $ugyldig();
      if ($h['usize'] > $maks || ($sum += $h['usize']) > $maks) feil('invalid', 'Filen er for stor.');
      $c = substr($b, $start, $h['csize']);
      if ($h['usize'] === 0) $d = '';
      elseif ($h['metode'] === 0) $d = $c;
      elseif ($h['metode'] === 8) $d = @gzinflate($c, $h['usize']);
      else $ugyldig();
      if (!is_string($d) || strlen($d) !== $h['usize'] || crc32($d) !== $h['crc']) $ugyldig();
      $ut[$navn] = $d;
    }
    return $ut;
  }
}

/* Lager og leser Excel-arbeidsbøker (xlsx). Bare det skjemaet trenger: tekst, fet skrift, utfyllingsfelt, kolonnebredder og nedtrekkslister. */
final class Xlsx {
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  /* Stiler: 0 vanlig, 1 overskrift, 2 utfyllingsfelt, 3 forklaring, 4 tittel, 5 fast verdi. */
  const STIL = ['vanlig' => 0, 'overskrift' => 1, 'felt' => 2, 'hjelp' => 3, 'tittel' => 4, 'fast' => 5];

  private static function x(string $s): string { return htmlspecialchars($s, ENT_XML1 | ENT_QUOTES, 'UTF-8'); }
  public static function kol(int $i): string { $s = ''; $i++; while ($i > 0) { $m = ($i - 1) % 26; $s = chr(65 + $m) . $s; $i = intdiv($i - 1, 26); } return $s; }

  /* $ark: [['navn' => ..., 'bredder' => [..], 'rader' => [[[tekst, stil], ...], ...], 'lister' => [[område, formel], ...], 'lås' => bool]] */
  public static function lag(array $ark): string {
    $f = [];
    $f['[Content_Types].xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' . "\n"
      . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      . implode('', array_map(fn($i) => '<Override PartName="/xl/worksheets/sheet' . ($i + 1) . '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>', array_keys($ark)))
      . '</Types>';
    $f['_rels/.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' . "\n"
      . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    $f['xl/workbook.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' . "\n"
      . '<workbook xmlns="' . self::NS . '" xmlns:r="' . self::NS_R . '"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'
      . implode('', array_map(fn($i, $a) => '<sheet name="' . self::x($a['navn']) . '" sheetId="' . ($i + 1) . '" r:id="rId' . ($i + 1) . '"/>', array_keys($ark), $ark))
      . '</sheets></workbook>';
    $f['xl/_rels/workbook.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' . "\n"
      . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      . implode('', array_map(fn($i) => '<Relationship Id="rId' . ($i + 1) . '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' . ($i + 1) . '.xml"/>', array_keys($ark)))
      . '<Relationship Id="rIdStil" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    $f['xl/styles.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' . "\n"
      . '<styleSheet xmlns="' . self::NS . '">'
      . '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF4F5964"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>'
      . '<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
      . '<fill><patternFill patternType="solid"><fgColor rgb="FFDCE3EA"/><bgColor indexed="64"/></patternFill></fill>'
      . '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF7D6"/><bgColor indexed="64"/></patternFill></fill>'
      . '<fill><patternFill patternType="solid"><fgColor rgb="FFF1F3F5"/><bgColor indexed="64"/></patternFill></fill></fills>'
      . '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFB7C0C9"/></left><right style="thin"><color rgb="FFB7C0C9"/></right><top style="thin"><color rgb="FFB7C0C9"/></top><bottom style="thin"><color rgb="FFB7C0C9"/></bottom><diagonal/></border></borders>'
      . '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      . '<cellXfs count="6">'
      . '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
      . '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
      . '<xf numFmtId="49" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1" applyProtection="1"><alignment vertical="top" wrapText="1"/><protection locked="0"/></xf>'
      . '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
      . '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
      . '<xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
      . '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    foreach ($ark as $i => $a) $f['xl/worksheets/sheet' . ($i + 1) . '.xml'] = self::ark($a, $i === 0);
    return Zip::lag($f);
  }
  private static function ark(array $a, bool $forst): string {
    $rader = '';
    foreach ($a['rader'] as $r => $celler) {
      $rader .= '<row r="' . ($r + 1) . '">';
      foreach ($celler as $k => $c) {
        if ($c === null) continue;
        [$tekst, $stil] = is_array($c) ? $c : [$c, 'vanlig'];
        $ref = self::kol($k) . ($r + 1); $s = self::STIL[$stil] ?? 0;
        $rader .= (string)$tekst === '' ? '<c r="' . $ref . '" s="' . $s . '"/>' : '<c r="' . $ref . '" s="' . $s . '" t="inlineStr"><is><t xml:space="preserve">' . self::x((string)$tekst) . '</t></is></c>';
      }
      $rader .= '</row>';
    }
    $kol = ''; foreach ($a['bredder'] ?? [] as $k => $b) $kol .= '<col min="' . ($k + 1) . '" max="' . ($k + 1) . '" width="' . $b . '" customWidth="1"/>';
    $frys = !empty($a['frys']) ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : '';
    $lister = '';
    foreach ($a['lister'] ?? [] as [$omr, $formel]) $lister .= '<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Ugyldig verdi" error="Velg en verdi fra listen." sqref="' . $omr . '"><formula1>' . self::x($formel) . '</formula1></dataValidation>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' . "\n"
      . '<worksheet xmlns="' . self::NS . '" xmlns:r="' . self::NS_R . '"><sheetViews><sheetView workbookViewId="0"' . ($forst ? ' tabSelected="1"' : '') . '>' . $frys . '</sheetView></sheetViews>'
      . ($kol !== '' ? '<cols>' . $kol . '</cols>' : '') . '<sheetData>' . $rader . '</sheetData>'
      . ($lister !== '' ? '<dataValidations count="' . count($a['lister']) . '">' . $lister . '</dataValidations>' : '')
      . '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>';
  }

  private static function xml(string $s): SimpleXMLElement {
    if (stripos($s, '<!DOCTYPE') !== false || stripos($s, '<!ENTITY') !== false) feil('invalid', 'Filen kan ikke leses. Lagre skjemaet som Excel-arbeidsbok (.xlsx) og prøv igjen.');
    $prev = libxml_use_internal_errors(true);
    $x = simplexml_load_string($s, SimpleXMLElement::class, LIBXML_NONET | LIBXML_COMPACT);
    libxml_clear_errors(); libxml_use_internal_errors($prev);
    if ($x === false) feil('invalid', 'Filen kan ikke leses. Lagre skjemaet som Excel-arbeidsbok (.xlsx) og prøv igjen.');
    return $x;
  }
  /* Attributt uten navnerom (SimpleXML leter ellers i elementets navnerom). */
  private static function at(SimpleXMLElement $x, string $k): string { foreach ($x->attributes() as $n => $v) if ($n === $k) return (string)$v; return ''; }
  private static function ns(SimpleXMLElement $x): string { $n = $x->getNamespaces(false); return (string)(reset($n) ?: self::NS); }
  private static function tekst(SimpleXMLElement $x, string $ns): string {
    $c = $x->children($ns); $s = '';
    if (isset($c->t)) $s .= (string)$c->t;
    foreach ($c->r as $r) $s .= (string)$r->children($ns)->t;
    return $s;
  }
  private static function sti(string $base, string $mal): string {
    if (str_starts_with($mal, '/')) return ltrim($mal, '/');
    $deler = explode('/', $base . '/' . $mal); $ut = [];
    foreach ($deler as $d) { if ($d === '' || $d === '.') continue; if ($d === '..') array_pop($ut); else $ut[] = $d; }
    return implode('/', $ut);
  }
  /* Leser arbeidsboken: [arknavn => [radnr => [kolonnenr => tekst]]]. Radnr fra 1, kolonnenr fra 0. */
  public static function les(string $b, int $maks = 20000000): array {
    $alle = Zip::les($b, $maks);
    if (!isset($alle['xl/workbook.xml'])) feil('invalid', 'Filen er ikke en Excel-arbeidsbok (.xlsx).');
    $wb = self::xml($alle['xl/workbook.xml']); $ns = self::ns($wb);
    $rel = [];
    if (isset($alle['xl/_rels/workbook.xml.rels'])) foreach (self::xml($alle['xl/_rels/workbook.xml.rels'])->children('http://schemas.openxmlformats.org/package/2006/relationships')->Relationship as $r) $rel[self::at($r, 'Id')] = self::sti('xl', self::at($r, 'Target'));
    $delte = [];
    $ssNavn = array_values(array_filter($rel, fn($t) => str_ends_with(strtolower($t), 'sharedstrings.xml')))[0] ?? 'xl/sharedStrings.xml';
    if (isset($alle[$ssNavn])) { $ss = self::xml($alle[$ssNavn]); $sn = self::ns($ss); foreach ($ss->children($sn)->si as $si) $delte[] = self::tekst($si, $sn); }
    $ut = [];
    foreach ($wb->children($ns)->sheets->children($ns)->sheet as $s) {
      $navn = trim(self::at($s, 'name')); $id = '';
      foreach ($s->attributes() as $k => $v) if ($k === 'id') $id = (string)$v;
      foreach ($s->attributes(self::NS_R) as $k => $v) if ($k === 'id') $id = (string)$v;
      if ($id === '') foreach ($s->getNamespaces(true) as $p => $u) foreach ($s->attributes($u) as $k => $v) if ($k === 'id') $id = (string)$v;
      $fil = $rel[$id] ?? null; if ($fil === null || !isset($alle[$fil])) continue;
      $x = self::xml($alle[$fil]); $xn = self::ns($x); $rader = []; $nr = 0;
      if (!isset($x->children($xn)->sheetData)) { $ut[$navn] = []; continue; }
      foreach ($x->children($xn)->sheetData->children($xn)->row as $row) {
        $nr = self::at($row, 'r') !== '' ? (int)self::at($row, 'r') : $nr + 1; $k = -1; $celler = [];
        foreach ($row->children($xn)->c as $c) {
          $k = preg_match('/^([A-Z]+)\d+$/', self::at($c, 'r'), $m) ? self::kolNr($m[1]) : $k + 1;
          $t = self::at($c, 't'); $cc = $c->children($xn);
          if ($t === 's') $v = $delte[(int)$cc->v] ?? '';
          elseif ($t === 'inlineStr') $v = isset($cc->is) ? self::tekst($cc->is, $xn) : '';
          elseif ($t === 'b') $v = (string)$cc->v === '1' ? 'Ja' : 'Nei';
          elseif ($t === 'e') $v = '';
          else { $v = (string)$cc->v; if ($t !== 'str' && is_numeric($v) && preg_match('/^-?\d+(\.0+)?$/', $v)) $v = (string)(int)$v; }
          $v = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', str_replace("\u{00A0}", ' ', $v)) ?? '');
          if ($v !== '') $celler[$k] = $v;
        }
        if ($celler) $rader[$nr] = $celler;
        if (count($rader) > 5000) feil('invalid', 'Skjemaet har for mange rader.');
      }
      $ut[$navn] = $rader;
    }
    return $ut;
  }
  public static function kolNr(string $s): int { $n = 0; foreach (str_split($s) as $ch) $n = $n * 26 + (ord($ch) - 64); return $n - 1; }
}

final class Oppstart {
  const MAKS_FIL = 2000000;
  const MAKS_PERSONER = 300;
  const PERSONRADER = 150;
  const ARK = ['veiledning' => 'Veiledning', 'plass' => 'Landingsplass', 'personer' => 'Personer', 'roller' => 'Roller', 'avdelinger' => 'Avdelinger'];
  const REGELVERK = ['Militær landingsplass' => ['mil'], 'EASA-sertifisert' => ['easa'], 'Nasjonal godkjenning (BSL)' => ['bsl'],
    'Militær og EASA-sertifisert' => ['mil', 'easa'], 'Militær og nasjonal godkjenning (BSL)' => ['mil', 'bsl']];
  const TILGANG = ['Ledelse' => 'mgmt', 'Bruker' => 'user', 'Lesetilgang' => 'reader'];
  const PLASSTYPE = ['Flyplass' => 'fly', 'Helikopterplass' => 'heli'];
  /* Rollene i arket Roller: funksjon, om den gjelder bare EASA, og om stedfortreder kan føres. */
  const ROLLER = [['lpsjef', false, true], ['smgr', false, true], ['am', true, true], ['cmm', true, true], ['opadm', false, false]];
  const FELT = [
    'navn' => ['Navn på landingsplassen', 'Må fylles ut.'],
    'icao' => ['ICAO-kode', 'Fire bokstaver, for eksempel ENXX. La feltet stå tomt hvis plassen ikke har kode.'],
    'regelverk' => ['Regelverk', 'Velg fra listen. Nasjonal godkjenning (BSL) kan kombineres med militær, men ikke med EASA.'],
    'plasstype' => ['Plasstype', 'Flyplass eller helikopterplass. En EASA-sertifisert plass er alltid flyplass.'],
    'kodetall' => ['Kodetall', '1, 2, 3 eller 4. Bare for flyplass. Kan stå tomt.'],
    'kodebokstav' => ['Kodebokstav', 'A til F. Kan stå tomt.'],
    'sertifikat' => ['Sertifikatnummer', 'Bare for EASA-sertifisert plass.'],
    'mindre' => ['Mindre kompleks organisasjon', 'Bare for EASA. Svar Ja bare når det er avklart med Luftfartstilsynet.'],
    'mindreRef' => ['Hvor avklaringen er dokumentert', 'Må fylles ut når svaret over er Ja. For eksempel brev fra Luftfartstilsynet med dato og referanse.'],
    'kunde' => ['Kunde', 'Navnet på kunden slik det står i LuBaS. Driftsadministrator fyller ut hvis plassen ikke vet det.'],
    'bestiltAv' => ['Bestilt av', 'Navn og stilling hos kunden som ber om oppstarten.'],
    'bestilling' => ['Henvisning til bestillingen', 'Avtale, e-post eller brev med dato.'],
    'utpekt' => ['Dokument der rollene er utpekt', 'For eksempel «Flyplassmanual kap. 1.3» eller en utnevnelse med dato.'],
  ];
  /* Standardavdelingene når Driftsadministrator ikke har satt egne (samme som i SMS). */
  const AVDELINGER_STD = [['d-led', 'Landingsplassledelse', true], ['d-drift', 'Operativ avdeling', false], ['d-plass', 'Plasstjenesten', false], ['d-br', 'Brann og redning', false],
    ['d-vakt', 'Vakthold/Sikkerhet', false], ['d-fbdrift', 'Eiendom og drift', false], ['d-fbel', 'Elektro', false], ['d-lts', 'Lufttrafikktjeneste', false],
    ['d-fs', 'Flysikring', false], ['d-ts', 'Teknisk avdeling', false], ['d-flo', 'Drivstoff', false]];

  private static function rolleNavn(string $f): string { return $f === 'lpsjef' ? 'Landingsplassjef' : Brukere::FUNCS[$f]; }
  private static function n(string $s): string { return mb_strtolower(trim(preg_replace('/\s+/u', ' ', $s))); }

  /* Avdelingene som gjelder nye plasser: Driftsadministrators standard (SMS-innstillingene), ellers LuBaS-standarden. Ledelsen står alltid først. */
  public static function avdelinger(): array {
    $m = Sentralt::hent('smsmaster'); $liste = $m ? felt($m, 'deptStd') : null; $ut = [];
    if (is_array($liste) && $liste) foreach ($liste as $d) {
      $id = (string)felt($d, 'id', ''); $navn = trim((string)felt($d, 'name', ''));
      if ($id !== '' && $navn !== '') $ut[] = ['id' => $id, 'navn' => $navn, 'ledelse' => (bool)felt($d, 'mgmt', false) || $id === 'd-led'];
    }
    if (!$ut) foreach (self::AVDELINGER_STD as [$id, $navn, $l]) $ut[] = ['id' => $id, 'navn' => $navn, 'ledelse' => $l];
    if (!array_filter($ut, fn($d) => $d['ledelse'])) array_unshift($ut, ['id' => 'd-led', 'navn' => 'Landingsplassledelse', 'ledelse' => true]);
    usort($ut, fn($a, $b) => $b['ledelse'] <=> $a['ledelse']);
    return $ut;
  }

  /* ---------- Malen ---------- */
  public static function mal(array $me): array {
    Tilgang::krevAdmin($me);
    $avd = self::avdelinger(); $ja = '"Ja,Nei"';
    $veil = ['navn' => self::ARK['veiledning'], 'bredder' => [110], 'rader' => array_map(fn($t) => [$t], [
      ['LuBaS: oppstartsskjema for ny landingsplass', 'tittel'], '',
      ['Slik fyller dere ut skjemaet', 'overskrift'],
      '1. Fyll ut arket «Landingsplass». Gule felt fylles ut.',
      '2. Før opp alle som skal bruke LuBaS i arket «Personer»: navn, e-post, telefon, tilgang og avdeling. E-posten brukes til innlogging.',
      '3. Skriv e-posten til personene som har rollene i arket «Roller». Personene må stå i arket «Personer».',
      '4. Svar Ja eller Nei for hver avdeling i arket «Avdelinger», og skriv e-posten til lederen.',
      '5. Lagre filen som Excel-arbeidsbok (.xlsx) og send den til Driftsadministrator.', '',
      ['Tilgang', 'overskrift'],
      'Ledelse: Landingsplassjef, Safety Manager og andre i ledelsen. Ser og behandler alt på landingsplassen.',
      'Bruker: melder saker, utfører kontroller og oppgaver, og ser det som gjelder egen avdeling.',
      'Lesetilgang: kan lese, men ikke endre.',
      'Personer med en rolle i arket «Roller» får tilgang Ledelse.', '',
      ['Dette skjer når skjemaet lastes inn', 'overskrift'],
      'Driftsadministrator laster inn skjemaet. LuBaS kontrollerer alt og viser en oversikt før noe lagres.',
      'Landingsplassen opprettes med riktig regelverk, krav, kontroller og myndighet. Personene får tilgang og roller.',
      'Hver ny person får en invitasjon på e-post. Lenken virker i 48 timer. Personen lager eget passord og setter opp tofaktor.',
      'Avdelingene og lederne tas i bruk når Safety Manager åpner SMS første gang.', '',
      ['Dette fylles inn i LuBaS etterpå', 'overskrift'],
      'Lokale prosedyrer, hyppighet merket «settes lokalt», roller i avdelingene og kompetanse.',
      'For nasjonal godkjenning (BSL): konsesjon, godkjenning og fly- og helikoptertyper.',
    ])];
    $rad = [[['Felt', 'overskrift'], ['Svar', 'overskrift'], ['Forklaring', 'overskrift']]]; $lister = [];
    $valg = ['regelverk' => '"' . implode(',', array_keys(self::REGELVERK)) . '"', 'plasstype' => '"Flyplass,Helikopterplass"', 'kodetall' => '"1,2,3,4"', 'kodebokstav' => '"A,B,C,D,E,F"', 'mindre' => $ja];
    foreach (self::FELT as $k => [$tittel, $hjelp]) {
      $r = count($rad) + 1; $rad[] = [[$tittel, 'fast'], ['', 'felt'], [$hjelp, 'hjelp']];
      if (isset($valg[$k])) $lister[] = ['B' . $r, $valg[$k]];
    }
    $plass = ['navn' => self::ARK['plass'], 'bredder' => [34, 44, 70], 'rader' => $rad, 'lister' => $lister, 'frys' => true];
    $prad = [[['Navn', 'overskrift'], ['E-post', 'overskrift'], ['Telefon', 'overskrift'], ['Tilgang', 'overskrift'], ['Avdeling', 'overskrift']]];
    for ($i = 0; $i < self::PERSONRADER; $i++) $prad[] = [['', 'felt'], ['', 'felt'], ['', 'felt'], ['', 'felt'], ['', 'felt']];
    $sisteP = self::PERSONRADER + 1; $sisteA = count($avd) + 1;
    $personer = ['navn' => self::ARK['personer'], 'bredder' => [30, 34, 18, 16, 28], 'rader' => $prad, 'frys' => true,
      'lister' => [['D2:D' . $sisteP, '"Ledelse,Bruker,Lesetilgang"'], ['E2:E' . $sisteP, self::ARK['avdelinger'] . '!$A$2:$A$' . $sisteA]]];
    $rrad = [[['Rolle', 'overskrift'], ['E-post', 'overskrift'], ['Stedfortreder (e-post)', 'overskrift'], ['Merknad', 'overskrift']]];
    foreach (self::ROLLER as [$f, $easa, $sf]) $rrad[] = [[self::rolleNavn($f), 'fast'], ['', 'felt'], $sf ? ['', 'felt'] : ['Ingen stedfortreder', 'fast'],
      [match ($f) { 'lpsjef', 'smgr' => 'Må fylles ut.', 'am', 'cmm' => 'Bare EASA-sertifisert plass. Bør fylles ut der.', 'opadm' => 'Kundens administrator. Kan stå tomt.', default => '' }, 'hjelp']];
    $roller = ['navn' => self::ARK['roller'], 'bredder' => [58, 34, 34, 44], 'rader' => $rrad, 'frys' => true];
    $arad = [[['Avdeling', 'overskrift'], ['Brukes', 'overskrift'], ['Leder (e-post)', 'overskrift'], ['Stedfortreder for leder (e-post)', 'overskrift'], ['Merknad', 'overskrift']]];
    foreach ($avd as $d) $arad[] = $d['ledelse'] ? [[$d['navn'], 'fast'], ['Ja', 'fast'], ['Landingsplassjef', 'fast'], ['Stedfortreder for landingsplassjef', 'fast'], ['Settes fra arket «Roller».', 'hjelp']]
      : [[$d['navn'], 'fast'], ['Ja', 'felt'], ['', 'felt'], ['', 'felt'], ['', 'hjelp']];
    $avdeling = ['navn' => self::ARK['avdelinger'], 'bredder' => [30, 10, 34, 34, 30], 'rader' => $arad, 'frys' => true, 'lister' => [['B3:B' . $sisteA, $ja]]];
    Logg::skriv('oppstart.mal', 'airports', null, null, $me);
    return ['navn' => 'LuBaS-oppstartsskjema.xlsx', 'data' => base64_encode(Xlsx::lag([$veil, $plass, $personer, $roller, $avdeling]))];
  }

  /* ---------- Kontroll ---------- */
  private static function dekod(string $b64): string {
    $b = base64_decode(preg_replace('/^data:[^,]*,/', '', $b64), true);
    if ($b === false || $b === '') feil('invalid', 'Filen mangler eller kan ikke leses.');
    if (strlen($b) > self::MAKS_FIL) feil('invalid', 'Filen er for stor. Største størrelse er 2 MB.');
    return $b;
  }
  /* Leser og kontrollerer skjemaet. Gir oversikten som vises, feil som stopper, varsler, og planen som brukes ved oppretting. Lagrer ingenting. */
  public static function kontroller(array $me, string $b64): array {
    Tilgang::krevAdmin($me);
    $bok = Xlsx::les(self::dekod($b64));
    $feil = []; $varsler = [];
    $arkene = [];
    foreach (self::ARK as $k => $navn) {
      if ($k === 'veiledning') continue;
      $funnet = null; foreach ($bok as $n => $rader) if (self::n($n) === self::n($navn)) $funnet = $rader;
      if ($funnet === null) $feil[] = "Arket «{$navn}» mangler. Bruk malen fra LuBaS.";
      $arkene[$k] = $funnet ?? [];
    }
    if ($feil) return self::svar($feil, $varsler);

    /* Landingsplass: feltene finnes på teksten i kolonne A, så rekkefølgen kan endres. */
    $v = [];
    foreach ($arkene['plass'] as $r) { $t = self::n((string)($r[0] ?? '')); foreach (self::FELT as $k => [$tittel]) if ($t === self::n($tittel)) $v[$k] = (string)($r[1] ?? ''); }
    $navn = trim(preg_replace('/\s+/u', ' ', $v['navn'] ?? ''));
    if ($navn === '') $feil[] = 'Landingsplass: skriv navnet på landingsplassen.';
    elseif (mb_strlen($navn) > 120) $feil[] = 'Landingsplass: navnet kan ha høyst 120 tegn.';
    $icao = strtoupper(preg_replace('/\s+/', '', $v['icao'] ?? ''));
    if ($icao !== '' && !preg_match('/^[A-Z]{4}$/', $icao)) $feil[] = "Landingsplass: ICAO-koden «{$icao}» må være fire bokstaver.";
    $reg = null; foreach (self::REGELVERK as $l => $x) if (self::n($l) === self::n($v['regelverk'] ?? '')) $reg = $x;
    if ($reg === null) $feil[] = ($v['regelverk'] ?? '') === '' ? 'Landingsplass: velg regelverk.' : "Landingsplass: regelverket «{$v['regelverk']}» finnes ikke. Velg fra listen.";
    $reg ??= [];
    $mil = in_array('mil', $reg, true); $easa = in_array('easa', $reg, true); $bsl = in_array('bsl', $reg, true);
    if ($bsl && !Sentralt::bslPaa()) $feil[] = 'Nasjonal godkjenning (BSL) er ikke slått på. Slå det på under Sikkerhetskopi og lagring først.';
    $pt = null; foreach (self::PLASSTYPE as $l => $x) if (self::n($l) === self::n($v['plasstype'] ?? '')) $pt = $x;
    if (($v['plasstype'] ?? '') !== '' && $pt === null) $feil[] = "Landingsplass: plasstypen «{$v['plasstype']}» finnes ikke. Velg Flyplass eller Helikopterplass.";
    if ($easa && $pt === 'heli') $feil[] = 'Landingsplass: en EASA-sertifisert plass er alltid flyplass.';
    $pt ??= $bsl ? 'heli' : 'fly';
    $kt = trim($v['kodetall'] ?? ''); if ($kt !== '' && !in_array($kt, ['1', '2', '3', '4'], true)) $feil[] = 'Landingsplass: kodetallet må være 1, 2, 3 eller 4.';
    if ($kt !== '' && $pt === 'heli') { $varsler[] = 'Kodetall gjelder ikke helikopterplass og tas ikke med.'; $kt = ''; }
    $kb = strtoupper(trim($v['kodebokstav'] ?? '')); if ($kb !== '' && !in_array($kb, ['A', 'B', 'C', 'D', 'E', 'F'], true)) $feil[] = 'Landingsplass: kodebokstaven må være A til F.';
    $sert = mb_substr(trim($v['sertifikat'] ?? ''), 0, 60);
    if ($sert !== '' && !$easa) { $varsler[] = 'Sertifikatnummer gjelder bare EASA-sertifisert plass og tas ikke med.'; $sert = ''; }
    $mindreTxt = self::n($v['mindre'] ?? ''); $mindre = $mindreTxt === 'ja';
    if ($mindreTxt !== '' && !in_array($mindreTxt, ['ja', 'nei'], true)) $feil[] = 'Landingsplass: svar Ja eller Nei på «Mindre kompleks organisasjon».';
    $mindreRef = mb_substr(trim($v['mindreRef'] ?? ''), 0, 300);
    if ($mindre && !$easa) { $varsler[] = 'Mindre kompleks organisasjon gjelder bare EASA og tas ikke med.'; $mindre = false; }
    if ($mindre && $mindreRef === '') $feil[] = 'Landingsplass: skriv hvor avklaringen om mindre kompleks organisasjon er dokumentert.';
    $bestAv = mb_substr(trim($v['bestiltAv'] ?? ''), 0, 190); $best = mb_substr(trim($v['bestilling'] ?? ''), 0, 300);
    if ($bestAv === '') $feil[] = 'Landingsplass: skriv hvem hos kunden som har bestilt oppstarten.';
    if ($best === '') $feil[] = 'Landingsplass: skriv henvisning til bestillingen eller avtalen.';
    $utpekt = mb_substr(trim($v['utpekt'] ?? ''), 0, 300);
    if ($utpekt === '') $feil[] = 'Landingsplass: skriv hvilket dokument rollene er utpekt i, for eksempel «Flyplassmanual kap. 1.3».';
    /* Kunden finnes på navnet. Med bare én kunde brukes den når feltet står tomt. */
    $kunder = Kunder::alle(); $kunde = null; $kt2 = self::n($v['kunde'] ?? '');
    if (!$kunder) $kunde = (object)['id' => Kunder::standard(), 'navn' => 'Kunde 1'];
    elseif ($kt2 === '' && count($kunder) === 1) $kunde = $kunder[0];
    else foreach ($kunder as $k) if (self::n((string)$k->navn) === $kt2) $kunde = $k;
    if (!$kunde) $feil[] = $kt2 === '' ? 'Landingsplass: skriv hvilken kunde plassen hører til.' : "Landingsplass: kunden «{$v['kunde']}» finnes ikke. Opprett kunden under Landingsplassregister først, eller rett navnet.";
    /* Plassen finnes ikke fra før (navn eller ICAO). */
    foreach (Landingsplasser::alle() as $id => $a) {
      if ($navn !== '' && self::n((string)felt($a, 'name', '')) === self::n($navn)) $feil[] = "Det finnes allerede en landingsplass som heter «{$navn}»" . (felt($a, 'archived') ? ' (arkivert)' : '') . '.';
      if ($icao !== '' && strtoupper((string)felt($a, 'icao', '')) === $icao) $feil[] = "ICAO-koden {$icao} er allerede brukt av «" . felt($a, 'name', $id) . '».';
    }

    /* Avdelinger. */
    $std = self::avdelinger(); $avd = []; $avdNavn = [];
    foreach ($std as $d) { $avd[$d['id']] = $d + ['brukes' => true, 'leder' => '', 'stedfortreder' => '', 'rad' => 0]; $avdNavn[self::n($d['navn'])] = $d['id']; }
    foreach ($arkene['avdelinger'] as $nr => $r) {
      if ($nr === 1) continue; $t = (string)($r[0] ?? ''); if ($t === '') continue;
      $id = $avdNavn[self::n($t)] ?? null;
      if ($id === null) { $feil[] = "Avdelinger, rad {$nr}: avdelingen «{$t}» finnes ikke i LuBaS. Bruk navnene i malen."; continue; }
      if ($avd[$id]['ledelse']) continue;
      $b = self::n((string)($r[1] ?? 'ja'));
      if (!in_array($b, ['ja', 'nei'], true)) $feil[] = "Avdelinger, rad {$nr}: svar Ja eller Nei under «Brukes».";
      $avd[$id]['brukes'] = $b !== 'nei'; $avd[$id]['rad'] = $nr;
      $avd[$id]['leder'] = mb_strtolower(trim((string)($r[2] ?? ''))); $avd[$id]['stedfortreder'] = mb_strtolower(trim((string)($r[3] ?? '')));
      if (!$avd[$id]['brukes'] && ($avd[$id]['leder'] !== '' || $avd[$id]['stedfortreder'] !== '')) $varsler[] = "Avdelingen «{$t}» brukes ikke. Leder og stedfortreder tas ikke med.";
    }

    /* Personer. */
    $pers = []; $hode = $arkene['personer'][1] ?? [];
    if (self::n((string)($hode[0] ?? '')) !== 'navn' || self::n((string)($hode[1] ?? '')) !== 'e-post') $feil[] = 'Arket «Personer» er endret. Første rad skal være Navn, E-post, Telefon, Tilgang og Avdeling. Bruk malen fra LuBaS.';
    foreach ($arkene['personer'] as $nr => $r) {
      if ($nr === 1) continue;
      $pn = trim(preg_replace('/\s+/u', ' ', (string)($r[0] ?? ''))); $e = mb_strtolower(trim((string)($r[1] ?? '')));
      $tlf = trim((string)($r[2] ?? '')); $tg = (string)($r[3] ?? ''); $an = (string)($r[4] ?? '');
      if ($pn === '' && $e === '' && $tlf === '' && $tg === '' && $an === '') continue;
      $h = "Personer, rad {$nr}";
      if ($pn === '') $feil[] = "{$h}: skriv navnet.";
      elseif (mb_strlen($pn) > 190) $feil[] = "{$h}: navnet er for langt.";
      if (!filter_var($e, FILTER_VALIDATE_EMAIL) || mb_strlen($e) > 190) { $feil[] = "{$h}: skriv en gyldig e-postadresse" . ($pn !== '' ? " for {$pn}" : '') . '.'; continue; }
      if (isset($pers[$e])) { $feil[] = "{$h}: {$e} står allerede på rad {$pers[$e]['rad']}."; continue; }
      if ($tlf !== '' && !preg_match('/^\+?[0-9 ()-]{5,30}$/', $tlf)) $feil[] = "{$h}: skriv telefonnummeret med sifre, for eksempel +47 900 00 000.";
      $rolle = null; foreach (self::TILGANG as $l => $x) if (self::n($l) === self::n($tg)) $rolle = $x;
      if ($tg !== '' && $rolle === null) $feil[] = "{$h}: tilgangen «{$tg}» finnes ikke. Velg Ledelse, Bruker eller Lesetilgang.";
      $did = '';
      if ($an !== '') { $did = $avdNavn[self::n($an)] ?? ''; if ($did === '') $feil[] = "{$h}: avdelingen «{$an}» finnes ikke."; elseif (!$avd[$did]['brukes']) $feil[] = "{$h}: avdelingen «{$an}» er merket at den ikke brukes."; }
      $pers[$e] = ['rad' => $nr, 'navn' => $pn, 'epost' => $e, 'telefon' => $tlf, 'rolle' => $rolle ?? 'user', 'oppgitt' => $rolle, 'avdeling' => $did, 'funcs' => [], 'stedfortreder' => [], 'leder' => [], 'id' => null, 'finnes' => false];
    }
    if (!$pers) $feil[] = 'Arket «Personer» er tomt. Før opp minst Landingsplassjef og Safety Manager.';
    if (count($pers) > self::MAKS_PERSONER) $feil[] = 'Høyst ' . self::MAKS_PERSONER . ' personer i ett skjema.';
    $finn = function (string $e, string $hvor) use (&$pers, &$feil): ?string {
      if ($e === '') return null;
      if (!isset($pers[$e])) { $feil[] = "{$hvor}: {$e} står ikke i arket «Personer»."; return null; }
      return $e;
    };

    /* Roller. */
    $roller = []; $stf = [];
    foreach ($arkene['roller'] as $nr => $r) {
      if ($nr === 1) continue; $t = (string)($r[0] ?? ''); if ($t === '') continue;
      $def = null; foreach (self::ROLLER as $x) if (self::n(self::rolleNavn($x[0])) === self::n($t)) $def = $x;
      if (!$def) { $feil[] = "Roller, rad {$nr}: rollen «{$t}» finnes ikke. Bruk rollene i malen."; continue; }
      [$f, $bareEasa, $kanSf] = $def; $e = mb_strtolower(trim((string)($r[1] ?? ''))); $s = $kanSf ? mb_strtolower(trim((string)($r[2] ?? ''))) : '';
      if ($bareEasa && !$easa && ($e !== '' || $s !== '')) { $feil[] = 'Roller: ' . self::rolleNavn($f) . ' gjelder bare EASA-sertifisert plass. Ta den bort, eller velg EASA som regelverk.'; continue; }
      $h = "Roller, «" . self::rolleNavn($f) . '»';
      if ($e = $finn($e, $h)) { $roller[$f] = $e; $pers[$e]['funcs'][] = $f; }
      if ($s = $finn($s, $h . ' (stedfortreder)')) {
        if ($s === ($roller[$f] ?? '')) $feil[] = "{$h}: samme person kan ikke være både rolleinnehaver og stedfortreder.";
        else { $stf[$f] = $s; $pers[$s]['stedfortreder'][] = $f; }
      }
    }
    foreach (['lpsjef', 'smgr'] as $f) if (!isset($roller[$f])) $feil[] = 'Roller: skriv e-posten til ' . self::rolleNavn($f) . '.';
    if ($easa) foreach (['am', 'cmm'] as $f) if (!isset($roller[$f])) $varsler[] = self::rolleNavn($f) . ' er ikke ført opp. Den kan registreres i LuBaS senere.';

    /* Avdelingsledere. */
    foreach ($avd as $id => &$d) {
      if ($d['ledelse'] || !$d['brukes']) { $d['leder'] = ''; $d['stedfortreder'] = ''; continue; }
      $h = "Avdelinger, «{$d['navn']}»";
      $d['leder'] = (string)$finn($d['leder'], $h);
      $d['stedfortreder'] = (string)$finn($d['stedfortreder'], $h . ' (stedfortreder)');
      if ($d['leder'] !== '' && $d['leder'] === $d['stedfortreder']) { $feil[] = "{$h}: leder og stedfortreder kan ikke være samme person."; $d['stedfortreder'] = ''; }
      if ($d['leder'] !== '') $pers[$d['leder']]['leder'][] = $id;
    }
    unset($d);

    /* Tilgang: rolleinnehavere får Ledelse. Personer som finnes fra før, beholder tilgangen sin (den gjelder alle plassene deres). */
    foreach ($pers as $e => &$p) {
      if ($p['funcs'] && $p['rolle'] !== 'mgmt') { if ($p['oppgitt'] !== null) $varsler[] = "{$p['navn']} har en rolle og får tilgang Ledelse."; $p['rolle'] = 'mgmt'; }
      if ($p['oppgitt'] === null && !$p['funcs']) $varsler[] = "{$p['navn']} mangler tilgang og får Bruker.";
      $u = Brukere::hentEpost($e);
      if ($u) {
        $p['id'] = $u['id']; $p['finnes'] = true;
        if ($u['rolle'] === 'admin') { $feil[] = "{$e} er Driftsadministrator og kan ikke føres opp på en landingsplass."; continue; }
        if ($u['disabled']) { $feil[] = "{$e} finnes i LuBaS, men er deaktivert. Aktiver personen under Brukere først."; continue; }
        if (!in_array($u['rolle'], Brukere::ROLLER, true)) { $feil[] = "{$e} har en tilgang LuBaS ikke bruker lenger. Rett den under Brukere først."; continue; }
        if ($p['rolle'] === 'mgmt' && $u['rolle'] !== 'mgmt') $feil[] = "{$p['navn']} ({$e}) finnes i LuBaS med tilgang " . array_search($u['rolle'], self::TILGANG, true) . ', men trenger Ledelse for rollen. Endre tilgangen under Brukere først. Det påvirker også de andre plassene personen har.';
        elseif ($p['rolle'] !== $u['rolle']) $varsler[] = "{$p['navn']} finnes i LuBaS og beholder tilgangen " . array_search($u['rolle'], self::TILGANG, true) . '.';
        if (self::n($u['navn']) !== self::n($p['navn']) && $p['navn'] !== '') $varsler[] = "{$e} finnes i LuBaS som «{$u['navn']}». Det navnet beholdes.";
        $p['rolle'] = $u['rolle']; $p['navn'] = $u['navn'];
      }
      if ($p['avdeling'] !== '' && $avd[$p['avdeling']]['ledelse'] && $p['rolle'] !== 'mgmt') { $varsler[] = "{$p['navn']} står i Landingsplassledelse, men har ikke tilgang Ledelse. Personen føres ikke opp der."; $p['avdeling'] = ''; }
    }
    unset($p);

    /* Sammenslåtte roller (samme regler som ellers i LuBaS). */
    if ($reg) {
      $plass = (object)['regelverk' => $reg, 'mil' => $mil, 'easa' => $easa, 'lessComplex' => $mindre, 'allmenn' => false];
      $pp = [];
      foreach ($pers as $e => $p) {
        foreach ($p['funcs'] as $f) if (isset(Rollekombinasjoner::FUNC_ROLLE[$f])) $pp[$e][Rollekombinasjoner::FUNC_ROLLE[$f]] = true;
        foreach ($p['stedfortreder'] as $f) if (isset(Rollekombinasjoner::FUNC_ROLLE[$f])) $pp[$e]['dep:' . Rollekombinasjoner::FUNC_ROLLE[$f]] = true;
      }
      foreach (Rollekombinasjoner::bruddFor($plass, array_map(fn($r) => array_keys($r), $pp)) as $b) {
        $hvem = $pers[$b['person']]['navn'] ?: $b['person'];
        $navnR = implode(' og ', array_map([self::class, 'kombNavn'], $b['roller']));
        if ($b['stopp']) $feil[] = "{$hvem} kan ikke ha rollene {$navnR} samtidig" . ($b['type'] === 'mindre' ? ' (bare tillatt på mindre kompleks organisasjon)' : '') . ". {$b['tekst']} ({$b['henvisning']})";
        else $varsler[] = "{$hvem} har rollene {$navnR}. Det er tillatt med vilkår: {$b['tekst']} ({$b['henvisning']}). Vilkåret bekreftes under Samsvar.";
      }
    }
    if (!Epost::smtp()) $varsler[] = 'E-post er ikke satt opp på serveren. Nye personer får et midlertidig passord som vises én gang etter opprettingen.';

    $profilNavn = array_search($reg, self::REGELVERK, true) ?: '';
    $oversikt = [
      'plass' => ['navn' => $navn, 'icao' => $icao, 'regelverk' => $profilNavn, 'plasstype' => $pt === 'heli' ? 'Helikopterplass' : 'Flyplass', 'kodetall' => $kt, 'kodebokstav' => $kb,
        'sertifikat' => $sert, 'mindre' => $easa ? ($mindre ? 'Ja' : 'Nei') : '', 'kunde' => $kunde ? (string)$kunde->navn : '', 'bestiltAv' => $bestAv, 'bestilling' => $best, 'utpekt' => $utpekt],
      'roller' => array_map(fn($x) => ['rolle' => self::rolleNavn($x[0]), 'navn' => isset($roller[$x[0]]) ? $pers[$roller[$x[0]]]['navn'] : '', 'stedfortreder' => isset($stf[$x[0]]) ? $pers[$stf[$x[0]]]['navn'] : ''],
        array_values(array_filter(self::ROLLER, fn($x) => !$x[1] || $easa))),
      'avdelinger' => array_values(array_map(fn($d) => ['navn' => $d['navn'], 'brukes' => $d['brukes'], 'ledelse' => $d['ledelse'],
        'leder' => $d['ledelse'] ? (isset($roller['lpsjef']) ? $pers[$roller['lpsjef']]['navn'] : '') : ($d['leder'] !== '' ? $pers[$d['leder']]['navn'] : ''),
        'stedfortreder' => $d['ledelse'] ? (isset($stf['lpsjef']) ? $pers[$stf['lpsjef']]['navn'] : '') : ($d['stedfortreder'] !== '' ? $pers[$d['stedfortreder']]['navn'] : ''),
        'medlemmer' => count(array_filter($pers, fn($p) => $p['avdeling'] === $d['id']))], $avd)),
      'personer' => array_values(array_map(fn($p) => ['navn' => $p['navn'], 'epost' => $p['epost'], 'telefon' => $p['telefon'], 'tilgang' => array_search($p['rolle'], self::TILGANG, true),
        'avdeling' => $p['avdeling'] !== '' ? $avd[$p['avdeling']]['navn'] : '', 'roller' => array_map([self::class, 'rolleNavn'], $p['funcs']), 'finnes' => $p['finnes']], $pers)),
    ];
    $plan = ['navn' => $navn, 'icao' => $icao, 'regelverk' => $reg, 'mil' => $mil, 'easa' => $easa, 'plasstype' => $pt, 'kodetall' => $kt, 'kodebokstav' => $kb, 'sertifikat' => $sert,
      'mindre' => $mindre, 'mindreRef' => $mindreRef, 'kunde' => $kunde ? (string)$kunde->id : '', 'bestAv' => $bestAv, 'bestilling' => $best, 'utpekt' => $utpekt,
      'avdelinger' => $avd, 'personer' => $pers, 'stedfortredere' => $stf];
    return self::svar($feil, $varsler, $oversikt, $plan);
  }
  public static function kombNavn(string $r): string {
    $f = array_search($r, Rollekombinasjoner::FUNC_ROLLE, true);
    if ($f !== false) return self::rolleNavn($f);
    if (str_starts_with($r, 'dep:')) { $g = array_search(substr($r, 4), Rollekombinasjoner::FUNC_ROLLE, true); if ($g !== false) return 'stedfortreder for ' . self::rolleNavn($g); }
    return $r;
  }
  private static function svar(array $feil, array $varsler, ?array $oversikt = null, ?array $plan = null): array {
    return ['ok' => !$feil, 'feil' => array_values(array_unique($feil)), 'varsler' => array_values(array_unique($varsler)), 'oversikt' => $oversikt, 'plan' => $plan];
  }
  /* Det nettleseren får se: oversikten, feil og varsler. Planen (med id-er) blir på serveren. */
  public static function sjekk(array $me, string $b64): array { $k = self::kontroller($me, $b64); unset($k['plan']); return $k; }

  /* ---------- Oppretting ---------- */
  public static function opprett(array $me, string $b64): array {
    $k = self::kontroller($me, $b64);
    if (!$k['ok']) feil('invalid', 'Skjemaet har feil og er ikke lagret. ' . $k['feil'][0], 409);
    $p = $k['plan']; $aid = ny_id('a');
    foreach ($p['personer'] as $e => $x) if (!$x['id']) $p['personer'][$e]['id'] = ny_id('u');
    $uid = fn(string $e) => $e === '' ? '' : $p['personer'][$e]['id'];
    /* Avdelingene og stedfortrederne tas i bruk når SMS startes på plassen (sms.html, applyOppstart). */
    $oppstart = (object)['at' => naa(), 'av' => $me['navn'], 'fil' => hash('sha256', self::dekod($b64)),
      'avdelinger' => array_values(array_map(fn($d) => (object)['id' => $d['id'], 'brukes' => $d['brukes'], 'leder' => $uid($d['leder']), 'nestleder' => $uid($d['stedfortreder']),
        'medlemmer' => array_values(array_map(fn($x) => $x['id'], array_filter($p['personer'], fn($x) => $x['avdeling'] === $d['id'])))], $p['avdelinger'])),
      'stedfortredere' => (object)array_map($uid, $p['stedfortredere'])];
    $a = (object)['id' => $aid, 'name' => $p['navn'], 'icao' => $p['icao'], 'regelverk' => $p['regelverk'], 'mil' => $p['mil'], 'easa' => $p['easa'], 'plasstype' => $p['plasstype'],
      'codeNumber' => $p['kodetall'] !== '' ? (int)$p['kodetall'] : null, 'kodebokstav' => $p['kodebokstav'], 'kunde' => $p['kunde'],
      'bestilling' => (object)['av' => $p['bestAv'], 'henvisning' => $p['bestilling']], 'oppstart' => $oppstart];
    if ($p['easa']) { $a->certNo = $p['sertifikat']; $a->lessComplex = $p['mindre']; $a->lessComplexRef = $p['mindre'] ? $p['mindreRef'] : ''; $a->easaAuto = true; }
    $nye = [];
    Db::tx(function () use ($me, $a, $aid, $p, &$nye) {
      Tjenester::lagreLandingsplasser($me, [$a]);
      $info = ['henvisning' => $p['utpekt']];
      foreach ($p['personer'] as $e => $x) {
        if (!$x['finnes']) {
          if (Brukere::hentEpost($e)) feil('exists', "E-postadressen {$e} ble tatt i bruk mens skjemaet ble kontrollert. Last inn skjemaet på nytt.", 409);
          $pw = Innlogging::midlertidig();
          Db::q('INSERT INTO brukere (id, epost, navn, rolle, funcs, pw_hash, must_change, created_at, created_by, telefon) VALUES (?,?,?,?,?,?,1,?,?,?)',
            [$x['id'], $e, $x['navn'], $x['rolle'], J([]), Innlogging::hash($pw), naa(), $me['id'], $x['telefon'] !== '' ? $x['telefon'] : null]);
          $nye[$x['id']] = $pw;
        }
        Db::q('INSERT IGNORE INTO tilgang (bruker_id, landingsplass_id) VALUES (?,?)', [$x['id'], $aid]);
        if ($x['rolle'] === 'mgmt') Roller::sett($x['id'], $aid, $x['funcs'], $me, $info);
        Roller::rydd($x['id']);
        Logg::skriv($x['finnes'] ? 'user.update' : 'user.create', 'users', $x['id'], ['epost' => $e, 'role' => $x['rolle'], 'landingsplass' => $aid, 'funcs' => $x['funcs'], 'henvisning' => $p['utpekt'], 'via' => 'oppstartsskjema'], $me);
      }
      Logg::skriv('airport.oppstart', 'airports', $aid, ['personer' => count($p['personer']), 'nye' => count($nye), 'fil' => $a->oppstart->fil], $me);
    });
    /* Invitasjon på e-post til hver ny person. Uten e-post vises det midlertidige passordet én gang. */
    $ut = [];
    foreach ($p['personer'] as $e => $x) {
      if (!isset($nye[$x['id']])) continue;
      $u = Brukere::hent($x['id']); $inv = $u ? Invitasjon::lag($u, $me) : null;
      $ut[] = ['name' => $x['navn'], 'username' => $e, 'pw' => $inv ? null : $nye[$x['id']]];
    }
    return ['aid' => $aid, 'name' => $p['navn'], 'nye' => $ut, 'tilgang' => count($p['personer']) - count($nye)];
  }
}
