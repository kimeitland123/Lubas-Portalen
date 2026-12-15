<?php
/* API-et: én inngang (public/api.php). Nettleseren sender {f, a} som JSON med CSRF-nøkkelen i hodet X-LPP-CSRF.
   Før innlogging og tofaktor er bare status, login, totp, changePassword, logout og logo åpne. Alt annet krever fullført innlogging. */
declare(strict_types=1);

final class Api {
  const AAPNE = ['status', 'login', 'totp', 'changePassword', 'logout', 'logo', 'inviteCheck', 'inviteAccept'];
  private static function s($a, string $k, int $max = 200): string { $v = felt($a, $k, ''); if (!is_string($v) || strlen($v) > $max) feil('invalid', 'Ugyldig verdi: ' . $k); return $v; }
  private static function liste($a, string $k): array { $v = felt($a, $k, []); if (!is_array($v)) feil('invalid', 'Ugyldig verdi: ' . $k); return $v; }
  private static function mod($a): string { $m = self::s($a, 'mod', 20); if (!isset(Register::TABELL[$m])) feil('invalid', 'Ukjent modul.'); return $m; }

  public static function kjor(string $f, $a) {
    if (!in_array($f, self::AAPNE, true)) $me = Okt::krev();
    switch ($f) {
      case 'status': return Innlogging::status();
      case 'login': return Innlogging::passord(self::s($a, 'email'), self::s($a, 'password', 300));
      case 'totp': return Innlogging::tofaktor(self::s($a, 'code', 20));
      case 'changePassword': return Innlogging::byttPassord(self::s($a, 'current', 300), self::s($a, 'pw1', 300), self::s($a, 'pw2', 300));
      case 'logout': return Innlogging::loggUt();
      case 'inviteCheck': return Invitasjon::sjekk(self::s($a, 'token', 80));
      case 'inviteAccept': return Invitasjon::godta(self::s($a, 'token', 80), self::s($a, 'pw1', 300), self::s($a, 'pw2', 300));
      case 'mailTest': return Epost::test($me);
      case 'mailNotifySet': return Fristvarsel::sett($me, (bool)felt($a, 'on', true));
      case 'mailPrefsSet': return Varslinger::sett($me, felt($a, 'prefs'));
      case 'profileSet': return Profil::lagre($me, $a);
      case 'emailStart': return Profil::epostStart($me, self::s($a, 'password', 300), self::s($a, 'email', 200));
      case 'emailConfirm': return Profil::epostBekreft($me, self::s($a, 'code', 20));
      case 'userIdentity': return Profil::adminEndre($me, self::s($a, 'id', 40), $a);
      case 'startSet': return Startside::sett($me, self::liste($a, 'start'));
      case 'logVerify': Tilgang::krevAdmin($me); return Logg::sjekkKjede();
      case 'copyStatus': return Nattkopi::status($me);
      case 'copyMail': return Nattkopi::settEpost($me, self::s($a, 'password', 200), self::s($a, 'email', 190));
      case 'copyKey': return Nattkopi::lagNokkel($me, self::s($a, 'password', 200));
      case 'copyNow': return Nattkopi::sendNaa($me);
      case 'logAnchor': Tilgang::krevAdmin($me); $nr = felt($a, 'nr'); if (!is_numeric($nr) || (int)$nr < 1) feil('invalid', 'Skriv linjenummeret fra e-posten.'); return Logg::sjekkAnker((int)$nr, self::s($a, 'hash', 100));
      case 'logo': return Tjenester::logo();
      case 'myData': return Personvern::mineData($me);
      case 'personData': return Personvern::person($me, self::s($a, 'id', 40));
      case 'personAnonymize': return Personvern::anonymiser($me, self::s($a, 'id', 40), self::s($a, 'confirm', 20));
      case 'weather': return Ekstern::vaer($me, self::s($a, 'aid', 60));
      case 'testdataStatus': return Tjenester::testdataStatus($me);
      case 'testdataDelete': return Tjenester::testdataSlett($me, self::s($a, 'confirm', 40));
      case 'testdataKeep': return Tjenester::testdataBehold($me);
      case 'postsRebuild': return Tjenester::posterBygg($me);
      case 'bslSet': return Tjenester::bslSett($me, (bool)felt($a, 'on', false));
      case 'logoPut': return Tjenester::logoLagre($me, self::s($a, 'variant', 10), self::s($a, 'data', 800000));
      case 'logoReset': return Tjenester::logoTilbake($me);

      /* SMS-kildekoden og innholdssettet. Gis bare ut etter innlogging med passord og tofaktor. */
      case 'klient': { $j = @file_get_contents(LPP_APP . '/klient.json'); if ($j === false) feil('unavailable', 'Portalen er ikke ferdig installert. Filen klient.json mangler i lpp-app.', 503); return json_decode($j); }
      /* 1.100.0: veiledningene for brukerens roller og plassprofiler. Serveren velger veiledninger og kapitler. */
      case 'veiledning': return Veiledning::hent($me);
      /* 1.103.0: opplæring i styringssystemet. Riktige svar på kontrollspørsmålene sendes aldri til nettleseren. */
      case 'oplMine': return Opplaering::mine($me, self::s($a, 'aid', 60));
      case 'oplFullfor': return Opplaering::fullfor($me, self::s($a, 'aid', 60), self::s($a, 'modul', 60), felt($a, 'svar'), self::s($a, 'kanal', 10));
      case 'oplOversikt': return Opplaering::oversikt($me, self::s($a, 'aid', 60));
      case 'oplHistorikk': return Opplaering::historikk($me, self::s($a, 'aid', 60), self::s($a, 'bruker', 64));
      case 'oplKvittering': return Opplaering::kvittering($me, self::s($a, 'id', 40));
      case 'oplLokale': return Opplaering::lokaleRediger($me, self::s($a, 'aid', 60));
      case 'oplLokalLagre': return Opplaering::lagreLokal($me, self::s($a, 'aid', 60), felt($a, 'x'));
      case 'oplVakt': return Opplaering::vakt($me, self::s($a, 'aid', 60), (bool)felt($a, 'start', false), felt($a, 'begrunnelse'));
      /* 1.105.0: bevisst overstyring. Rapporten, vurderingen og reglene som er gjort om til sperre. */
      case 'ovListe': return Overstyring::liste($me, self::s($a, 'aid', 60));
      case 'ovVurder': return Overstyring::vurder($me, self::s($a, 'aid', 60), self::s($a, 'id', 40), self::s($a, 'utfall', 20), (string)felt($a, 'merknad', ''));
      case 'ovOppsett': return Overstyring::settOppsett($me, self::s($a, 'aid', 60), felt($a, 'sperrer', []));
      case 'oplOppsett': return Opplaering::settOppsett($me, self::s($a, 'aid', 60), felt($a, 'intervall'), felt($a, 'av', []), felt($a, 'krav', []));
      case 'start': try { Tjenester::dagligKopi(); } catch (Throwable $e) { error_log('LPP daglig kopi: ' . $e->getMessage()); }
        /* 1.18.0: kopien utenfor webhotellet lages etter at svaret er sendt, så ingen venter på den. Ingen cron trengs. */
        register_shutdown_function(static function () { if (function_exists('fastcgi_finish_request')) fastcgi_finish_request(); ignore_user_abort(true); @set_time_limit(600); try { Nattkopi::hvisTid(); } catch (Throwable $e) { error_log('LPP kopi utenfor: ' . $e->getMessage()); }
          /* 1.28.0: de daglige varslene, når cron ikke er satt opp. */
          try { Varslinger::hvisTid(); } catch (Throwable $e) { error_log('LPP varsler: ' . $e->getMessage()); } });
        return ['user' => Brukere::pub($me) + ['emailPending' => Profil::venter($me['id'])], 'airports' => (object)Landingsplasser::synlige($me), 'meta' => (object)array_diff_key(Sentralt::alle(), Sentralt::INTERNE)] + Brukeradmin::stab($me);
      case 'kunder': return Kunder::liste($me);
      case 'kundePut': return Kunder::lagre($me, felt($a, 'k'));
      /* Oppstartsskjema (Excel): mal, kontroll uten lagring, og oppretting. Bare Driftsadministrator. */
      case 'oppstartMal': return Oppstart::mal($me);
      case 'oppstartSjekk': return Oppstart::sjekk($me, self::s($a, 'fil', 3000000));
      case 'oppstartOpprett': return Oppstart::opprett($me, self::s($a, 'fil', 3000000));
      case 'airportsPut': return Tjenester::lagreLandingsplasser($me, self::liste($a, 'items'));
      case 'airportExport': return Tjenester::eksporterPlass($me, self::s($a, 'aid', 60));
      case 'airportsDel': Tjenester::slettLandingsplasser($me, self::liste($a, 'ids')); return ['ok' => true];
      case 'airportMods': return Tjenester::moduler($me, self::s($a, 'aid', 60), felt($a, 'mods'));
      case 'airportNames':
        if (!(Tilgang::isMgmt($me) || Tilgang::isSmUser($me) || Tilgang::hasFull($me) || $me['rolle'] === 'admin')) nekt();
        /* Gjennomgang 13.12.2026: bare plasser hos samme kunde som brukerens egne plasser. Navn på andre kunders plasser sendes ikke til nettleseren. */
        $alle = Landingsplasser::alle(); $kunder = Landingsplasser::kunderFor($me, $alle);
        $o = []; foreach ($alle as $id => $x) if (!felt($x, 'archived') && ($me['rolle'] === 'admin' || isset($kunder[Landingsplasser::kunde($x)]))) $o[] = ['id' => (string)$id, 'name' => (string)felt($x, 'name', $id)]; return $o;
      case 'metaPut': Tjenester::lagreSentralt($me, self::liste($a, 'items')); return ['ok' => true];

      case 'modGet': { $m = self::mod($a); $aid = self::s($a, 'aid', 60); return ['data' => Tjenester::hentModul($me, $m, $aid), 'versjon' => Register::versjon($m, $aid)]; }
      case 'modVersion': { $m = self::mod($a); $aid = self::s($a, 'aid', 60); Tilgang::krevLese($me, $aid); return ['versjon' => Register::versjon($m, $aid)]; }
      case 'modPatch': { $m = self::mod($a); $aid = self::s($a, 'aid', 60);
        if ($m === 'sms') return Sms::endre($me, $aid, felt($a, 'patch'), false); /* Driftsadministrator endrer ikke SMS direkte (flytting av oppgaver går via userMoveWork) */
        return Tjenester::endreModul($me, $m, $aid, felt($a, 'patch')); }
      case 'smsInbox': Sms::innboks($me, self::s($a, 'from', 60), self::s($a, 'to', 60), felt($a, 'msg')); return ['ok' => true];
      case 'clearUserData':
        Tilgang::krevAdmin($me); if (!Konfig::get('allow_clear', false)) nekt('Tømming er sperret på denne serveren.');
        $navn = Tjenester::taKopi($me, 'for-tomming');
        Db::tx(function () { foreach (['sms_register', 'sms_plass', 'sms_fortrolig', 'sms_poster', 'dokumenter', 'samsvar'] as $t) Db::q("DELETE FROM $t"); });
        Logg::skriv('clear', null, null, ['kopi' => $navn], $me); return ['ok' => true, 'kopi' => $navn];

      case 'ltList': { $aid = felt($a, 'aid'); return Tjenester::ltListe($me, is_string($aid) && $aid !== '' ? $aid : null); }
      case 'ltAdd': return Tjenester::ltRegistrer($me, felt($a, 'x'));
      case 'ltSet': Tjenester::ltSett($me, self::s($a, 'id', 100), felt($a, 'patch'), felt($a, 'entry')); return ['ok' => true];
      case 'compare': return Tjenester::sammenligning($me);
      case 'kulturList': return Kultur::liste($me, self::s($a, 'aid', 60));
      case 'kulturNew': return Kultur::ny($me, self::s($a, 'aid', 60), felt($a, 'x'));
      case 'kulturClose': Kultur::lukk($me, self::s($a, 'id', 40)); return ['ok' => true];
      case 'kulturAnswer': return Kultur::svar($me, self::s($a, 'id', 40), felt($a, 'svar'));
      case 'myCalendar': return Kalender::mine($me, self::s($a, 'from', 10), self::s($a, 'to', 10));
      case 'userOpenWork': return Tjenester::apneOppgaver($me, self::s($a, 'id', 40));
      case 'userMoveWork': Tjenester::flyttOppgaver($me, self::s($a, 'id', 40), self::s($a, 'aid', 60), self::s($a, 'to', 60)); return ['ok' => true];

      case 'fbList': return Tjenester::fbListe($me);
      case 'fbAdd': return Tjenester::fbNy($me, felt($a, 'x'));
      case 'fbSet': Tjenester::fbSett($me, self::s($a, 'id', 100), felt($a, 'patch')); return ['ok' => true];

      case 'usersList': return Brukeradmin::liste($me);
      case 'userCreate': return Brukeradmin::opprett($me, felt($a, 'b'));
      case 'userUpdate': return Brukeradmin::endre($me, self::s($a, 'id', 40), felt($a, 'b'));
      case 'userResetPw': return Brukeradmin::nyttPassord($me, self::s($a, 'id', 40));
      case 'userResetTotp': return Brukeradmin::nullstillTofaktor($me, self::s($a, 'id', 40));
      case 'userDelete': return Brukeradmin::slett($me, self::s($a, 'id', 40));
      case 'staff': return Brukeradmin::stab($me);
      case 'logList': Tilgang::krevAdmin($me); return Logg::liste(min(500, max(1, (int)felt($a, 'limit', 100))));

      case 'comboStatus': { $aid = self::s($a, 'aid', 60); Tilgang::krevLese($me, $aid); return ['rules' => Rollekombinasjoner::regler(), 'breaches' => Rollekombinasjoner::brudd($aid, Register::data('sms', $aid))]; }

      /* 1.29.0: drift av kunder, bare for Driftsadministrator i testmiljøet. Bare driftsdata, aldri kundedata. */
      case 'kundeDrift': return Kundedrift::status($me);
      case 'kundeDriftOppdater': return Kundedrift::oppdaterAlle($me);
      case 'kundeDriftKopi': return Kundedrift::kopiAlle($me);
      case 'backupNow': Tilgang::krevAdmin($me); return ['name' => Tjenester::taKopi($me, 'manuell')];
      case 'backupList': return Tjenester::kopier($me);
    }
    feil('invalid', 'Ukjent funksjon.', 404);
  }
}
