"""Ordrett forskriftstekst til BSL-kravregisteret (1.20.0).

Kravene i kravregisteret er korte sammendrag. Denne modulen henter den ordrette teksten fra filene i BSL-kilder/
(bare filer merket «ordrett», hentet fra Lovdata 11.12.2026) og legger den ved hvert punkt som «ordrett».
Punkter som gjelder hele kapitler, vedlegg eller retningslinjer, får ingen ordrett tekst. Der vises henvisningen.

Bruk fra lag_innhold.py:  ordrett_bsl(kravregisterBsl, '/mnt/project-files/BSL-kilder')
Eller alene for kontroll:  python3 innhold/bsl_ordrett.py /mnt/project-files/BSL-kilder
"""
import glob, os, re, sys

FILER = {  # forskrift i punktet -> filnavn (uten mappe)
    'BSL A 1-1': 'BSL-A-1-1-FOR-2001-01-05-11-ordrett.txt',
    'BSL A 1-3': 'BSL-A-1-3-FOR-2016-07-01-868-ordrett.txt',
    'BSL E 1-1': 'BSL-E-1-1-FOR-2007-01-11-40-ordrett.txt',
    'BSL E 1-2': 'BSL-E-1-2-FOR-2001-10-30-1231-ordrett.txt',
    'BSL E 3-2': 'BSL-E-3-2-FOR-2006-07-06-968-ordrett.txt',
    'BSL E 3-3': 'BSL-E-3-3-FOR-2002-12-03-1382-ordrett.txt',
    'BSL E 3-5': 'BSL-E-3-5-FOR-2005-04-29-418-ordrett.txt',
    'BSL E 3-6': 'BSL-E-3-6-FOR-2004-04-16-629-ordrett.txt',
    'BSL E 4-1': 'BSL-E-4-1-FOR-2003-06-27-935-ordrett.txt',
    'BSL E 4-2': 'BSL-E-4-2-FOR-2004-04-27-670-ordrett.txt',
    'BSL E 4-3': 'BSL-E-4-3-FOR-2004-08-26-1245-ordrett.txt',
    'BSL E 4-4': 'BSL-E-4-4-FOR-2006-05-12-545-ordrett.txt',
    'Sikkerhetsstyring': 'sikkerhetsstyring-bakketjenesten-ordrett.txt',
    'FOR-2003-08-21-1068': 'sikkerhetsstyring-bakketjenesten-ordrett.txt',
}
NOTE = re.compile(r'^\s*0 (Endret|Tilføyd|Opphevet|Endres|Fastsatt)\b')
SIDE = re.compile(r'^\s*(\d\d/\d\d/\d\d, \d+:\d\d [AP]M .*Lovdata|https://lovdata\.no/\S+\s+\d+/\d+)\s*$')


def les(fil):
    """Gir {paragraf: {ledd: tekst, '': hele paragrafen}}. Paragraf er '4' eller '2-1'."""
    linjer = [l.rstrip() for l in open(fil, encoding='utf-8') if not SIDE.match(l) and not NOTE.match(l)]
    par, cur, ledd = {}, None, ''
    for l in linjer:
        m = re.match(r'^\s*§\s*(\d+(?:-\d+)?)\.\s+(\S.*)$', l)
        if m:
            cur = m.group(1); ledd = ''; par[cur] = {'': []}; continue
        if cur is None:
            continue
        m = re.match(r'^\s*\*?\s*\((\d+)\)\s*(.*)$', l)
        if m:
            ledd = m.group(1); par[cur].setdefault(ledd, []); par[cur][ledd].append(m.group(2)); par[cur][''].append(l.strip()); continue
        if re.match(r'^\s*Kapittel \d+\.', l):
            cur = None; continue
        if l.strip():
            par[cur].setdefault(ledd, []).append(l.strip())
            if ledd: par[cur][''].append(l.strip())
    rens = lambda xs: re.sub(r'\s+', ' ', ' '.join(xs)).replace('- ', '-').strip()
    return {p: {k: rens(v) for k, v in d.items() if v} for p, d in par.items()}


def deler(punkt):
    """'BSL E 4-4 § 4 (1)' -> [('BSL E 4-4', '4', ['1'])]. Gir [] når punktet ikke kan slås opp ordrett."""
    ut, forskrift = [], None
    for del_ in re.split(r'\s*;\s*', punkt):
        m = re.match(r'^(BSL [AE] \d-\d|Sikkerhetsstyring|FOR-\d{4}-\d\d-\d\d-\d+)?\s*(.*)$', del_)
        forskrift = m.group(1) or forskrift; rest = m.group(2)
        rest = re.sub(r'\s+og\s+vedlegg\s+\d+$', '', rest)
        mp = re.fullmatch(r'§\s*(\d+)\s+pkt\.\s+([\d.,–\s]+?(?:\s+og\s+[\d.]+)?)(?:\s+[a-z])?', rest)
        if forskrift and mp:
            pk = []
            for x in re.split(r'\s*,\s*|\s+og\s+', mp.group(2).strip()):
                a, _, b = x.partition('–')
                if b:
                    h, f, t = a.rsplit('.', 1)[0], int(a.rsplit('.', 1)[1]), int(b.rsplit('.', 1)[1]); pk += [f'{h}.{i}' for i in range(f, t + 1)]
                else: pk.append(a)
            ut.append((forskrift, mp.group(1), [('pkt', x) for x in pk])); continue
        if not forskrift or re.search(r'kap\.|vedlegg|retningslinjer|pkt\.|§§|nr\.', rest):
            return []
        for biter in re.split(r'\s+og\s+(?=§)', rest):
            m2 = re.match(r'^§\s*(\d+(?:-\d+)?)(?:–(\d+))?\s*(.*)$', biter)
            if not m2:
                return []
            p, etter = m2.group(1), m2.group(3).strip()
            if m2.group(2):
                if etter or '-' in p: return []
                ut += [(forskrift, str(i), []) for i in range(int(p), int(m2.group(2)) + 1)]; continue
            if not etter or re.fullmatch(r'(annet|første|andre|tredje) ledd', etter):
                ut.append((forskrift, p, [])); continue
            ledd = []
            for a, b in re.findall(r'\((\d+)\)(?:–\((\d+)\))?', etter):
                ledd += [str(i) for i in range(int(a), int(b or a) + 1)]
            if not ledd or re.sub(r'\(\d+\)|–|\s|og|[a-z](?:–[a-z])?$', '', etter):
                return []
            bm = re.search(r'\)\s*([a-z])(?:–([a-z]))?$', etter)
            bokst = [chr(c) for c in range(ord(bm.group(1)), ord(bm.group(2) or bm.group(1)) + 1)] if bm else []
            if bokst and len(ledd) != 1: return []
            ut.append((forskrift, p, [(l, bokst) for l in ledd] if bokst else ledd))
    return ut


def ordrett_bsl(register, mappe):
    cache = {}
    funnet = 0
    for k in register:
        if k['punkt'].startswith(('BSL', 'Sikkerhetsstyring', 'FOR-')): punkt = k['punkt']
        elif 'FOR-2003-08-21-1068' in k['kilde']: punkt = 'Sikkerhetsstyring ' + k['punkt']
        else: punkt = k['kilde'].split(' (')[0] + ' ' + k['punkt']
        biter = deler(punkt); tekster = []
        for forskrift, p, ledd in biter:
            fil = FILER.get(forskrift)
            if not fil or not os.path.exists(os.path.join(mappe, fil)):
                tekster = []; break
            cache.setdefault(fil, les(os.path.join(mappe, fil)))
            d = cache[fil].get(p)
            if not d:
                tekster = []; break
            if ledd and isinstance(ledd[0], tuple) and ledd[0][0] == 'pkt':
                hel = d['']; ok = True
                for _, x in ledd:
                    m3 = re.search(r'(?:^|\s)' + re.escape(x) + r'\s+(.*?)(?=\s\d+\.\d+\s+[A-ZÆØÅ]|$)', hel)
                    if not m3: ok = False; break
                    tekster.append(f'{x} {m3.group(1).strip()}')
                if not ok: tekster = []; break
            elif ledd and isinstance(ledd[0], tuple):
                (l, bokst), = ledd
                if l not in d: tekster = []; break
                biter2 = [re.search(r'(?:^|\s)' + b + r'[.)]\s+(.*?)(?=\s[a-z][.)]\s|$)', d[l]) for b in bokst]
                if not all(biter2): tekster = []; break
                tekster += [f'({l}) {b}. {x.group(1).strip()}' for b, x in zip(bokst, biter2)]
            elif ledd:
                if not all(l in d for l in ledd):
                    tekster = []; break
                tekster += [f'({l}) {d[l]}' for l in ledd]
            else:
                tekster.append(d[''])
        if tekster:
            k['ordrett'] = '\n'.join(tekster); funnet += 1
        else:
            k.pop('ordrett', None)
    return funnet


if __name__ == '__main__':
    import json
    reg = json.load(open(os.path.join(os.path.dirname(__file__), '..', 'kilde', 'innhold.json')))['kravregisterBsl']
    n = ordrett_bsl(reg, sys.argv[1])
    print(n, 'av', len(reg), 'punkter fikk ordrett tekst')
    for k in reg:
        if 'ordrett' not in k: print('  uten:', k['punkt'])
