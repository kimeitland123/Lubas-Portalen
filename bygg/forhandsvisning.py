#!/usr/bin/env python3
"""Lager forhåndsvisningen av portalen (én HTML-fil med oppdiktede data og en liksom-server i nettleseren).
Bruk: python3 bygg/forhandsvisning.py  →  ut/LuBaS-forhandsvisning.html (portalen, med LuBaS APP ved siden av)
       python3 bygg/forhandsvisning.py --demo  →  ut/demo/index.html (kundedemo for nettsiden: velkomstvindu med rollevalg, uten Driftsadministrator, noindex)
Bygger på server/app/portal.html og klient.json. Kjør bygg/bygg.py først."""
import json, re, pathlib, sys
DEMO = '--demo' in sys.argv[1:]
TOM = '--tom' in sys.argv[1:]  # demo uten data: grunnlaget for lag-demodata.js
R = pathlib.Path(__file__).resolve().parent.parent
F = R / 'bygg' / 'forhandsvisning'
html = (R / 'server/app/portal.html').read_text(encoding='utf-8')
klient = (R / 'server/app/klient.json').read_text(encoding='utf-8')
regler = (R / 'server/app/innhold/rollekombinasjoner.json').read_text(encoding='utf-8')
veil = (R / 'server/app/innhold/veiledninger.json').read_text(encoding='utf-8')
start = '{"mods":{},"ver":{}}' if TOM else (F / ('demodata.json' if DEMO else 'startdata.json')).read_text(encoding='utf-8')  # demoen: data laget med lag-demodata.js
json.loads(klient); json.loads(start); json.loads(veil)
regler_liste = json.loads(regler); regler_liste = regler_liste.get('regler', regler_liste) if isinstance(regler_liste, dict) else regler_liste
def blokk(i, t): return f'<script type="application/json" id="{i}">{t.replace("</", "<\\/")}</script>\n'
# Sikkerhetsregelen (CSP) tillater bare portalens egne skript. Forhåndsvisningen legger til egne, så regelen tas ut her.
html, n = re.subn(r'<meta http-equiv="Content-Security-Policy"[^>]*>', '<!-- Forhåndsvisning: ingen nettverkskall. Liksom-serveren svarer i nettleseren. -->', html, count=1); assert n == 1
if DEMO: html = html.replace('<title>LuBaS-portalen</title>', '<title>LuBaS – demo med oppdiktede data</title>\n<meta name="robots" content="noindex, nofollow">\n<meta name="description" content="Prøv LuBaS, sikkerhetsstyringssystemet for landingsplasser, med oppdiktede data.">', 1)
html = html.replace('<title>LuBaS-portalen</title>', '<title>LuBaS-portalen – forhåndsvisning</title>\n<meta name="claude:search" content="Forhåndsvisning av et sikkerhetsstyringssystem for landingsplasser med oppdiktede data. Du bytter mellom roller nederst og prøver saker, risiko, kontroller, søk og arbeidslister. Mobilappen står ved siden av med samme data. Mørk sidemeny og lyse arbeidsflater, som en nettportal for flyplassdrift.">', 1)
# 1.99.0: LuBaS APP ved siden av portalen. Appen (server/app/app.html) får liksom-serveren og deler datalageret med portalen.
app = (R / 'server/app/app.html').read_text(encoding='utf-8')
app, n = re.subn(r'<meta http-equiv="Content-Security-Policy"[^>]*>', '', app, count=1); assert n == 1
gml = "url: () => new URL('../api.php', location.href).pathname,"; assert app.count(gml) == 1
app = app.replace(gml, "url: () => 'api.php', /* forhåndsvisning: rammen har ingen egen adresse */")
i = app.index('<body'); i = app.index('>', i) + 1
app = app[:i] + '\n<script>\n' + (F / 'forh-server.js').read_text(encoding='utf-8') + '\n</script>\n' + app[i:]
j = app.rindex('</body>'); app = app[:j] + '<script>\n' + (F / 'forh-app.js').read_text(encoding='utf-8') + '\n</script>\n' + app[j:]
inn = blokk('forh-app', json.dumps(app, ensure_ascii=False)) + blokk('forh-klient', klient) + blokk('forh-regler', json.dumps(regler_liste, ensure_ascii=False)) + blokk('forh-start', start) + blokk('forh-veil', veil) + '<script>\n' + (F / 'forh-server.js').read_text(encoding='utf-8') + '\n</script>\n'
i = html.index('<body'); i = html.index('>', i) + 1
html = html[:i] + '\n' + inn + html[i:]
html = html.replace('</head>', '<style>' + (F / 'verktoy.css').read_text(encoding='utf-8') + ((F / 'demo.css').read_text(encoding='utf-8') if DEMO else '') + '</style>\n</head>', 1)
j = html.rindex('</body>')
html = html[:j] + ('<script>window.LUBAS_DEMO = true;</script>\n' if DEMO else '') + '<script>\n' + (F / 'forh-verktoy.js').read_text(encoding='utf-8') + '\n</script>\n' + ('<script>\n' + (F / 'demo.js').read_text(encoding='utf-8') + '\n</script>\n' if DEMO else '') + html[j:]
if DEMO: assert 'claude:search' not in html and 'noindex' in html
ut = R / 'ut' / ('demo-tom.html' if TOM else 'demo/index.html' if DEMO else 'LuBaS-forhandsvisning.html'); ut.parent.mkdir(exist_ok=True); ut.write_text(html, encoding='utf-8')
print(ut, len(html.encode()), 'byte')
