<?php
/* Fletting av endringer (patch) i SMS-registeret og dokumentasjonen. Samme regler som SmsMerge.apply og mergeRec i utgaven på Begrenset system,
   flyttet til serveren. En endring: {v:1, keys:{nøkkel:{t:'set'|'arr'|'log'|'seq', …}}}. Objekter er stdClass, lister er array. */
declare(strict_types=1);

final class Fletting {
  const FORBUDT = ['__proto__', 'constructor', 'prototype'];
  private static function nokkel($id): string { return 's:' . (is_scalar($id) ? (string)$id : J($id)); }

  public static function gyldig($p): void {
    if (!er_obj($p) || felt($p, 'v') !== 1 || !er_obj(felt($p, 'keys'))) feil('invalid', 'Ugyldig endring.');
    foreach (get_object_vars($p->keys) as $k => $op) {
      if (in_array($k, self::FORBUDT, true) || !er_obj($op) || !in_array(felt($op, 't'), ['set', 'arr', 'log', 'seq'], true)) feil('invalid', 'Ugyldig endring.');
      if ($op->t === 'arr' && (!is_string(felt($op, 'id')) || !is_array(felt($op, 'up', [])) || !is_array(felt($op, 'rm', [])) || !is_array(felt($op, 'order', [])))) feil('invalid', 'Ugyldig endring.');
    }
  }

  /* mergeRec: fletter én post felt for felt. $r = lagret, $x = min, $b = slik posten var da jeg begynte. */
  public static function post($r, $x, $b) {
    if (!er_obj($r) || !er_obj($b)) return $x;
    $out = clone $r; $nokler = array_unique(array_merge(array_keys(get_object_vars($x)), array_keys(get_object_vars($b))));
    foreach ($nokler as $k) {
      if ($k === '__proto__') continue;
      $harM = property_exists($x, $k); $harB = property_exists($b, $k); $harR = property_exists($r, $k);
      $mv = $harM ? $x->$k : null; $bv = $harB ? $b->$k : null; $rv = $harR ? $r->$k : null;
      $Jm = $harM ? J($mv) : '#u'; $Jb = $harB ? J($bv) : '#u'; $Jr = $harR ? J($rv) : '#u';
      if ($Jm === $Jb) continue;
      if ($Jr === $Jb || !$harR) { if (!$harM) unset($out->$k); else $out->$k = $mv; continue; }
      $harId = fn($a) => is_array($a) && array_reduce($a, fn($ok, $o) => $ok && er_obj($o) && is_string(felt($o, 'id')), true);
      if ($harM && $harB && $harR && $harId($mv) && $harId($rv) && $harId($bv)) {
        $bm = []; foreach ($bv as $o) $bm[$o->id] = J($o);
        $rm = []; foreach ($rv as $o) $rm[$o->id] = $o;
        $mm = []; foreach ($mv as $o) $mm[$o->id] = $o;
        $res = [];
        foreach ($rv as $o) { $m = $mm[$o->id] ?? null; if ($m) $res[] = (J($m) !== ($bm[$o->id] ?? null)) ? $m : $o; elseif (!isset($bm[$o->id])) $res[] = $o; }
        foreach ($mv as $o) if (!isset($rm[$o->id]) && !isset($bm[$o->id])) $res[] = $o;
        $out->$k = $res;
      } elseif (!$harM) unset($out->$k); else $out->$k = $mv;
    }
    return $out;
  }

  private static function nyId($r, string $id, array &$have): string {
    if (preg_match('/^([A-Z]+)-(\d{4})-(\d+)$/', $id, $m)) {
      if (!er_obj(felt($r, 'seq'))) $r->seq = new stdClass();
      $n = max((int)felt($r->seq, $m[1], 0), (int)$m[3]);
      do { $n++; $c = $m[1] . '-' . $m[2] . '-' . str_pad((string)$n, strlen($m[3]), '0', STR_PAD_LEFT); } while (isset($have[self::nokkel($c)]));
      $r->seq->{$m[1]} = $n; return $c;
    }
    do { $c = $id . '-' . substr(base_convert(bin2hex(random_bytes(3)), 16, 36), 0, 4); } while (isset($have[self::nokkel($c)]));
    return $c;
  }

  /* SmsMerge.apply: legger endringen oppå lagret versjon. Nye poster som har fått samme id som en post en annen nettopp har lagret, får ny id.
     Med $del (1.23.0) kopieres bare listene endringen gjelder. Resten deles med $remote, som da ikke må brukes til å sammenligne etterpå
     for andre nøkler enn dem endringen gjelder. Det sparer minne og tid når registeret er stort (mange års data). */
  public static function bruk($remote, $patch, bool $del = false) {
    self::gyldig($patch);
    if (!er_obj($remote)) $r = new stdClass();
    elseif (!$del) $r = kopi($remote);
    else {
      $r = clone $remote;
      foreach (array_merge(array_keys(get_object_vars($patch->keys)), ['seq']) as $k) if (property_exists($r, $k)) $r->$k = kopi($r->$k);
    }
    $ren = [];
    foreach (get_object_vars($patch->keys) as $k => $op) {
      if ($op->t !== 'arr' || !property_exists($r, $k) || !is_array($r->$k)) continue;
      $have = []; foreach ($r->$k as $x) if (er_obj($x) && property_exists($x, $op->id)) $have[self::nokkel($x->{$op->id})] = J($x);
      foreach ((array)felt($op, 'nw', []) as $nid) {
        $mine = null; foreach ((array)felt($op, 'up', []) as $x) if (er_obj($x) && felt($x, $op->id) === $nid) { $mine = $x; break; }
        if (isset($have[self::nokkel($nid)]) && $have[self::nokkel($nid)] !== ($mine === null ? '#u' : J($mine))) { $nn = self::nyId($r, (string)$nid, $have); $ren[] = [$nid, $nn]; $have[self::nokkel($nn)] = ''; }
      }
    }
    $txt = J($patch->keys); foreach ($ren as [$a, $b]) $txt = str_replace(J($a), J($b), $txt);
    $keys = json_decode($txt, false);
    foreach (get_object_vars($keys) as $k => $op) {
      if (in_array($k, self::FORBUDT, true)) continue;
      if ($op->t === 'set') { if (felt($op, 'del')) unset($r->$k); else $r->$k = felt($op, 'v'); }
      elseif ($op->t === 'seq') {
        $s = er_obj(felt($r, $k)) ? $r->$k : new stdClass();
        foreach (get_object_vars(er_obj(felt($op, 'v')) ? $op->v : new stdClass()) as $a => $n) if ((is_int($n) || is_float($n)) && $a !== '__proto__') { $g = felt($s, $a, 0); $s->$a = max(is_numeric($g) ? $g + 0 : 0, $n); }
        $r->$k = $s;
      }
      elseif ($op->t === 'log') { $r->$k = array_slice(array_merge(is_array(felt($op, 'add')) ? $op->add : [], is_array(felt($r, $k)) ? $r->$k : []), 0, 1500); }
      elseif ($op->t === 'arr') {
        $id = $op->id; $cur = array_values(array_filter(is_array(felt($r, $k)) ? $r->$k : [], fn($x) => er_obj($x)));
        $rm = []; foreach ((array)felt($op, 'rm', []) as $x) $rm[self::nokkel($x)] = true;
        $map = []; foreach ($cur as $x) { $n = self::nokkel(felt($x, $id)); if (!isset($rm[$n])) $map[$n] = $x; }
        $bs = felt($op, 'bs');
        foreach ((array)felt($op, 'up', []) as $x) {
          if (!er_obj($x)) continue; $n = self::nokkel(felt($x, $id)); $b = er_obj($bs) ? felt($bs, (string)felt($x, $id)) : null;
          $map[$n] = ($b !== null && isset($map[$n])) ? self::post($map[$n], $x, $b) : $x;
        }
        $order = []; foreach ((array)felt($op, 'order', []) as $i) { $n = self::nokkel($i); if (isset($map[$n]) && !isset($order[$n])) $order[$n] = true; }
        $extra = []; $iExtra = []; foreach ($cur as $x) { $n = self::nokkel(felt($x, $id)); if (isset($map[$n]) && !isset($order[$n]) && !isset($iExtra[$n])) { $extra[] = $n; $iExtra[$n] = true; } }
        $forst = $cur ? self::nokkel(felt($cur[0], $id)) : null;
        $seq = ($extra && $cur && $extra[0] === $forst) ? array_merge($extra, array_keys($order)) : array_merge(array_keys($order), $extra);
        $res = []; foreach ($seq as $n) $res[] = $map[$n];
        $r->$k = $res;
      }
    }
    return $r;
  }
}
