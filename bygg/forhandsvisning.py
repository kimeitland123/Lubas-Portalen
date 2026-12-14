#!/usr/bin/env python3
"""Lager forhåndsvisningen av portalen (én HTML-fil med oppdiktede data og en liksom-server i nettleseren).
Bruk: python3 bygg/forhandsvisning.py  →  ut/LuBaS-forhandsvisning.html
Bygger på server/app/portal.html og klient.json. Kjør bygg/bygg.py først."""
import json, re, pathlib
R = pathlib.Path(__file__).resolve().parent.parent
F = R / 'bygg' / 'forhandsvisning'
html = (R / 'server/app/portal.html').read_text(encoding='utf-8')
klient = (R / 'server/app/klient.json').read_text(encoding='utf-8')
regler = (R / 'server/app/innhold/rollekombinasjoner.json').read_text(encoding='utf-8')
veil = (R / 'server/app/innhold/veiledninger.json').read_text(encoding='utf-8')
start = (F / 'startdata.json').read_text(encoding='utf-8')
json.loads(klient); json.loads(start); json.loads(veil)
regler_liste = json.loads(regler); regler_liste = regler_liste.get('regler', regler_liste) if isinstance(regler_liste, dict) else regler_liste
def blokk(i, t): return f'<script type="application/json" id="{i}">{t.replace("</", "<\\/")}</script>\n'
# Sikkerhetsregelen (CSP) tillater bare portalens egne skript. Forhåndsvisningen legger til egne, så regelen tas ut her.
html, n = re.subn(r'<meta http-equiv="Content-Security-Policy"[^>]*>', '<!-- Forhåndsvisning: ingen nettverkskall. Liksom-serveren svarer i nettleseren. -->', html, count=1); assert n == 1
html = html.replace('<title>LuBaS-portalen</title>', '<title>LuBaS-portalen – forhåndsvisning</title>\n<meta name="claude:search" content="Forhåndsvisning av et sikkerhetsstyringssystem for landingsplasser med oppdiktede data. Du bytter mellom roller nederst og prøver saker, risiko, kontroller, søk og arbeidslister. Mørk sidemeny og lyse arbeidsflater, som en nettportal for flyplassdrift.">', 1)
inn = blokk('forh-klient', klient) + blokk('forh-regler', json.dumps(regler_liste, ensure_ascii=False)) + blokk('forh-start', start) + blokk('forh-veil', veil) + '<script>\n' + (F / 'forh-server.js').read_text(encoding='utf-8') + '\n</script>\n'
i = html.index('<body'); i = html.index('>', i) + 1
html = html[:i] + '\n' + inn + html[i:]
html = html.replace('</head>', '<style>' + (F / 'verktoy.css').read_text(encoding='utf-8') + '</style>\n</head>', 1)
j = html.rindex('</body>')
html = html[:j] + '<script>\n' + (F / 'forh-verktoy.js').read_text(encoding='utf-8') + '\n</script>\n' + html[j:]
ut = R / 'ut' / 'LuBaS-forhandsvisning.html'; ut.parent.mkdir(exist_ok=True); ut.write_text(html, encoding='utf-8')
print(ut, len(html.encode()), 'byte')
