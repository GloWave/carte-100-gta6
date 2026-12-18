#!/usr/bin/env python3
"""Met à jour les lieux de data/gta6.json depuis gtadb (CC BY 4.0), sans casser la progression.

La progression est enregistrée par identifiant de lieu, or gtadb réutilise ou déplace parfois ses identifiants.
Un identifiant dont le lieu a bougé de plus de 150 m reçoit un suffixe de version (L3941 → L3941.2) : il
redevient « à faire » à son nouvel emplacement au lieu d'y emporter une validation faite ailleurs.

Usage : python3 tools/build-lieux.py   (bibliothèque standard ; compare avec le data/gta6.json présent)
"""
import json, math, os, urllib.request

URL = 'https://raw.githubusercontent.com/rolux/gtadb.org/HEAD/map/data/6/landmarks.json'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'gta6.json')
MOVED = 150  # mètres

# étiquettes gtadb → catégories de l'app ; le reste (notes internes, sources…) est ignoré
KEEP = {'residential', 'retail', 'transportation', 'demolished', 'natural', 'industrial', 'hotel', 'leisure', 'government',
        'closed', 'utilities', 'landmark', 'public', 'restaurant', 'construction', 'office', 'agriculture', 'enterable', 'events', 'unconfirmed'}
ALIAS = {t: c for c, ts in {
    'restaurant': 'bar food fastfood streetfood ice beer deli juice drinks nightclub stripclub',
    'retail': 'convenience clothes clothing electronics liquor guns shoes casual formal jewels pawn hair tattoos souvenirs thrift supermarket sportswear streetwear bargain curiosity curiosities pharmacy diamonds loans bank',
    'garage': 'gas modshop garage paynspray pay\'n\'spray carwash',
    'transportation': 'bus train metro metromover airport marina ferry',
    'government': 'police jail prison hospital airbase',
    'leisure': 'gym tennis golf racetrack sports volleyball recreation',
    'landmark': 'sculpture', 'utilities': 'utility', 'unconfirmed': 'uncomfirmed',
}.items() for t in ts.split()}
DROP = ('//duplicate-of', '//doesnt')


def types(tags):
    out = []
    for t in tags or []:
        t = t.lstrip('#')
        t = t if t in KEEP else ALIAS.get(t)
        if t and t not in out:
            out.append(t)
    return out


def main():
    data = json.load(open(OUT, encoding='utf-8'))
    req = urllib.request.Request(URL, headers={'User-Agent': 'carte-100-build'})
    new = json.loads(urllib.request.urlopen(req, timeout=60).read())
    prev = {l[0].split('.')[0]: l for l in data['lieux']}
    x0, y0, x1, y1 = data['bounds']
    out, added, moved = [], 0, []
    for k, v in new.items():
        if not v or not v[1] or any(t.startswith(DROP) for t in v[6] or []):
            continue
        x, y = round(v[1][0], 1), round(v[1][1], 1)
        if not (x0 <= x <= x1 and y0 <= y <= y1):
            continue
        p, ident = prev.get(k), k
        if not p:
            added += 1
        else:
            ident = p[0]
            if math.dist(p[2:4], (x, y)) > MOVED:
                ident = k + '.' + str(int((p[0].split('.') + ['1'])[1]) + 1)
                moved.append(ident)
        out.append([ident, v[0], x, y, types(v[6])])
    gone = set(prev) - {l[0].split('.')[0] for l in out}
    if len(out) < len(prev) * .9:
        raise SystemExit(f'Source suspecte : {len(out)} lieux contre {len(prev)} avant, rien n\'est écrit.')
    data['lieux'] = out
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(prev)} → {len(out)} lieux : {added} ajoutés, {len(gone)} retirés, {len(moved)} identifiants déplacés')


if __name__ == '__main__':
    main()
