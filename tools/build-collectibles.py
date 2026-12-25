#!/usr/bin/env python3
"""Construit data/collectibles.dat : objets et activités du 100 % de GTA 6, cachés pour éviter les spoils.

Source : Open GTA 6 Map (https://github.com/fbritoferreira/gta6), CC BY 4.0.
Les coordonnées de la source sont les pixels du niveau 0 des tuiles gtadb (1024 px pour 32 768 m) :
  x_m = 32·x − 16384, y_m = 16384 − 32·y  (vérifié sur 935 lieux communs, écart médian 2,5 m).

Le fichier produit est du JSON compressé (deflate) puis encodé en base64 : illisible d'un coup d'œil,
pas un coffre-fort. L'app le décode avec DecompressionStream.

Usage : python3 tools/build-collectibles.py   (depuis la racine du projet, bibliothèque standard seulement)
"""
import base64, json, os, time, urllib.request, zlib

REPO = 'fbritoferreira/gta6'
RAW = f'https://raw.githubusercontent.com/{REPO}/HEAD/public/'
OUT = os.path.join(os.path.dirname(__file__), '..', 'data', 'collectibles.dat')
SKIP_GROUPS = {'Places'}          # commerces, hôtels… : pas des objectifs du 100 %


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'carte-100-build'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def to_m(x, y):
    return round(32 * x - 16384, 1), round(16384 - 32 * y, 1)


def describe(l, fr):
    d = (fr.get(l['id'], {}).get('d') or l.get('description') or '').strip(' .;') if l.get('description') else ''
    return '' if d.lower() in l.get('name', '').lower() else d[0].upper() + d[1:] + ('' if d[-1] in '!?)' else '.')


def main():
    cats = json.loads(get(RAW + 'data/categories.json'))
    locs = json.loads(get(RAW + 'data/locations.json'))
    fr = json.loads(get(RAW + 'data/l10n-fr.json')).get('items', {})       # descriptions traduites par la source
    sha = json.loads(get(f'https://api.github.com/repos/{REPO}/commits/HEAD'))['sha']
    dists = json.loads(get(RAW + 'data/districts.json'))
    tree = json.loads(get(f'https://api.github.com/repos/{REPO}/git/trees/HEAD?recursive=1'))
    shots = {t['path'][len('public/'):] for t in tree.get('tree', []) if t['path'].startswith('public/screenshots/')}

    kinds = [k for k in cats['kinds'] if k['group'] not in SKIP_GROUPS]
    idx = {k['key']: i for i, k in enumerate(kinds)}
    items = []
    for l in locs:
        if l['kind'] not in idx:
            continue
        x, y = to_m(l['x'], l['y'])
        shot = l.get('screenshot') if l.get('screenshot') in shots else ''
        items.append([l['id'], idx[l['kind']], x, y, l.get('name', ''), l.get('type', ''), describe(l, fr), shot])
    regions = [{'name': d['name'], 'rings': [[list(to_m(px, py)) for px, py in ring] for ring in d['rings']]} for d in dists]

    payload = {
        'source': 'Open GTA 6 Map (CC BY 4.0) — https://github.com/' + REPO,
        'shotBase': f'https://raw.githubusercontent.com/{REPO}/{sha}/public/',   # version figée : les photos ne bougent plus
        'generated': time.strftime('%Y-%m-%d'),
        'kinds': [{'key': k['key'], 'name': k['name'], 'icon': k['icon'], 'group': k['group']} for k in kinds],
        'items': items,
        'regions': regions,
    }
    raw = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode()
    data = base64.b64encode(zlib.compress(raw, 9)).decode()
    with open(OUT, 'w') as f:
        f.write(data)
    print(f'{len(items)} objets, {len(kinds)} catégories, {len(regions)} régions → {OUT} ({len(data) // 1024} Ko)')


if __name__ == '__main__':
    main()
