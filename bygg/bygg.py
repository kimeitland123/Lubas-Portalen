"""Setter sammen nettversjonen av LuBaS-portalen fra kildefilene.
Lager server/app/portal.html (siden) og server/app/portal.csp (sikkerhetsregelen som index.php sender i HTTP-hodet).
Hvert kjørbare skript får sin SHA-256 i sikkerhetsregelen. Endres ett tegn uten å bygge på nytt, nekter nettleseren å kjøre skriptet.
Bruk: python3 bygg/bygg.py"""
import re, hashlib, base64, os, json
ROT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); K = os.path.join(ROT, 'kilde'); UT = os.path.join(ROT, 'server', 'app')
r = lambda f: open(os.path.join(K, f), encoding='utf8').read()

hode = r('portal-hode-og-veiledninger.html')

# LuBaS-logoene (SVG i kilde/logo) som data-adresser. Menyen bruker den mørke logoen uten egen bakgrunn.
def svg(navn, uten_bunn=False):
  s = re.sub(r'\s+', ' ', r('logo/' + navn)).strip()
  if uten_bunn: s, n = re.subn(r'<rect x="-6" y="-6"[^>]*/>', '', s, count=1); assert n == 1
  return 'data:image/svg+xml;base64,' + base64.b64encode(s.encode()).decode()
LOGO = {'__LOGO_IKON__': svg('lubas-app-ikon.svg'), '__LOGO_LYS__': svg('lubas-logo-lys.svg'), '__LOGO_MORK__': svg('lubas-logo-mork.svg'), '__LOGO_MORK_MENY__': svg('lubas-logo-mork.svg', True)}
portal_js = r('portal.js')
for k, v in LOGO.items(): assert portal_js.count(k) == 1, k; portal_js = portal_js.replace(k, v)
# Nettversjonen: nettleseren får snakke med egen server (api.php), ellers ingenting.
gammel = "connect-src 'none'"
assert hode.count(gammel) == 1
hode = hode.replace(gammel, "connect-src 'self'")
assert hode.count('<script>window.LPP_WEB = true;</script>') == 1

# Siden som sendes uten innlogging, inneholder bare programkoden og innloggingen.
# SMS-kildekoden og innholdssettet legges i klient.json, som api.php gir ut først etter innlogging med tofaktor.
# 1.100.0: veiledningene (kilde/veiledninger/*.html) legges i innhold/veiledninger.json. Serveren gir hver bruker bare
# veiledningene rollen har, og bare kapitlene for profilen til plassene (lib/veiledning.php).
VEIL = ['bruker', 'bruker-en', 'app', 'leder', 'sm', 'ledelse', 'les', 'oppstart', 'admin']
PROFILER = {'mil', 'easa', 'bsl'}
def profil(v):
  p = [x.strip() for x in (v or '').split(',') if x.strip()]
  assert set(p) <= PROFILER, 'Ukjent profil: ' + v
  return [x for x in ('mil', 'easa', 'bsl') if x in p]
def veiledning(navn):
  t = r('veiledninger/' + navn + '.html')
  assert '<template' not in t and '<script' not in t.lower() and '<iframe' not in t.lower(), navn + ': skript og rammer er ikke lov i veiledningene'
  assert not re.search(r'<[^>]+\son\w+=', t), navn + ': hendelsesattributter er ikke lov i veiledningene'
  deler = re.split(r'(<h2[^>]*>.*?</h2>)', t, flags=re.S)
  intro, kapitler, sett = deler[0].strip(), [], set()
  assert '<h2' not in intro, navn
  for i in range(1, len(deler), 2):
    m = re.fullmatch(r'<h2 data-kap="([a-z0-9][a-z0-9-]{0,59})"(?: data-profil="([a-z,]+)")?>(.*?)</h2>', deler[i], flags=re.S)
    assert m, navn + ': overskriften mangler data-kap eller har feil form: ' + deler[i][:120]
    kid, kp, tittel = m.group(1), profil(m.group(2)), m.group(3).strip()
    assert kid not in sett, navn + ': kapitlet finnes to ganger: ' + kid
    sett.add(kid)
    innhold, biter, pos = deler[i + 1], [], 0
    for d in re.finditer(r'<div data-profil="([a-z,]+)">(.*?)</div>', innhold, flags=re.S):
      assert '<div' not in d.group(2), navn + '/' + kid + ': avsnitt for en profil kan ikke ha div inni seg'
      if innhold[pos:d.start()].strip(): biter.append({'profil': [], 'html': innhold[pos:d.start()].strip() + '\n'})
      biter.append({'profil': profil(d.group(1)), 'html': d.group(2).strip() + '\n'})
      pos = d.end()
    if innhold[pos:].strip(): biter.append({'profil': [], 'html': innhold[pos:].strip() + '\n'})
    assert all('<div' not in b['html'] for b in biter), navn + '/' + kid + ': div uten data-profil'
    kapitler.append({'id': kid, 'tittel': tittel, 'profil': kp, 'deler': biter})
  assert kapitler, navn + ' har ingen kapitler'
  return {'intro': intro, 'kapitler': kapitler}
veiledninger = {k: veiledning(k) for k in VEIL}
html = (hode
  + '\n<script>\n' + r('felles.js') + '\n</script>\n'
  + '<script>\n' + r('veiledning.js').rstrip('\n') + '\n</script>\n'
  + '<script>\n' + r('opplaering.js').rstrip('\n') + '\n</script>\n'
  + '<script>\n' + portal_js.rstrip('\n') + '\n</script>\n'
  + '<script>\n' + r('vendor/qrcode.js').rstrip('\n') + '\n</script>\n'
  + '<script>\n' + r('web.js').rstrip('\n') + '\n</script>\n</body>\n</html>\n')

def skript(doc): return [m.group(1) for m in re.finditer(r'<script(?![^>]*type="(?:text/plain|application/json)")[^>]*>(.*?)</script>', doc, flags=re.S)]
sms_doc = re.sub(r'<\\(/?)script', r'<\1script', r('sms.html'), flags=re.I)
hasher = sorted(set("'sha256-" + base64.b64encode(hashlib.sha256(b.encode('utf8')).digest()).decode() + "'" for b in skript(html) + skript(sms_doc)))
html = html.replace('__SCRIPT_HASHES__', ' '.join(hasher)); assert '__SCRIPT_HASHES__' not in html

meta = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)">', html).group(1)
csp = meta + "; frame-ancestors 'none'"
open(os.path.join(UT, 'portal.html'), 'w', encoding='utf8').write(html)
open(os.path.join(UT, 'portal.csp'), 'w', encoding='utf8').write(csp + '\n')
klient = {'sms': r('sms.html').replace('__SCRIPT_HASHES__', ' '.join(hasher)), 'innhold': json.load(open(os.path.join(K, 'innhold.json'), encoding='utf8'))}
json.dump(klient, open(os.path.join(UT, 'klient.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
assert '__SCRIPT_HASHES__' not in klient['sms']
json.dump(veiledninger, open(os.path.join(UT, 'innhold', 'veiledninger.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
for ord_ in ('id="lpp-sms-src"', 'id="lpp-innhold"', '<template id="help-', 'demoStart', 'Fjellheim', 'TRAINING_USERS'):
  assert ord_ not in html, 'Siden uten innlogging inneholder ' + ord_
# Ingen merking om hvordan portalen er laget, og ingen merking om kvalitetssikring (Liam 10.12.2026).
alt = html + json.dumps(klient, ensure_ascii=False) + json.dumps(veiledninger, ensure_ascii=False)
for ord_ in ('Laget med KI', 'kunstig intelligens', 'KI_MARK', 'DOC_MARK'):
  assert ord_ not in alt, 'Bygget inneholder ' + ord_
print('portal.html', len(html.encode()), 'byte, sha256', hashlib.sha256(html.encode()).hexdigest())
print('portal.csp ', len(hasher), 'skript-hasher')

# LuBaS APP (1.11.0): egen side for mobil i lpp-app/app.html, med egen sikkerhetsregel (app.csp). Serveres av www/intern/app/index.php.
app_js = r('app.js')
assert app_js.count('__LOGO_IKON__') == 1 and app_js.count('__VER__') == 1
VER = re.search(r"const VER = 'LuBaS ([^']+)'", portal_js).group(1)
app_js = app_js.replace('__LOGO_IKON__', LOGO['__LOGO_IKON__']).replace('__VER__', VER)
app_html = r('app.html').replace('</body>', '<script>\n' + r('veiledning.js').rstrip('\n') + '\n</script>\n<script>\n' + r('opplaering.js').rstrip('\n') + '\n</script>\n<script>\n' + app_js.rstrip('\n') + '\n</script>\n</body>')
app_hash = sorted(set("'sha256-" + base64.b64encode(hashlib.sha256(b.encode('utf8')).digest()).decode() + "'" for b in skript(app_html)))
app_html = app_html.replace('__SCRIPT_HASHES__', ' '.join(app_hash)); assert '__SCRIPT_HASHES__' not in app_html
app_csp = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]+)">', app_html).group(1) + "; frame-ancestors 'none'"
for ord_ in ('Laget med KI', 'kunstig intelligens', 'Fjellheim'):
  assert ord_ not in app_html, 'Appen inneholder ' + ord_
open(os.path.join(UT, 'app.html'), 'w', encoding='utf8').write(app_html)
open(os.path.join(UT, 'app.csp'), 'w', encoding='utf8').write(app_csp + '\n')
print('app.html   ', len(app_html.encode()), 'byte,', len(app_hash), 'skript-hash')
