# Usage: npm run photos
# Put pictures in my-photos/ named after the player, such as "Devon Conway.jpg". This crops them and adds them to the site.
# Only use pictures you have the right to publish.
import os, re, json, glob, unicodedata, difflib
from crop_photos import crop
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); js = lambda f: os.path.join(ROOT, 'public', 'js', f)
norm = lambda s: re.sub(r'[^a-z]+', ' ', unicodedata.normalize('NFD', s).lower()).strip()
def load(f): t = open(js(f), encoding='utf8').read(); return json.loads(t[t.index('export default ') + 15:].rstrip().rstrip(';'))
D, P = load('data.js'), load('photos.js'); names = {norm(p['name']): p['name'] for p in D['list'] + [q for t in D['teams'] for q in t['squad']]}
added = 0
for f in sorted(glob.glob(os.path.join(ROOT, 'my-photos', '*.*'))):
    base = os.path.splitext(os.path.basename(f))[0]
    if not re.search(r'\.(jpe?g|png|webp|bmp)$', f, re.I): continue
    n = names.get(norm(base))
    if not n: close = difflib.get_close_matches(norm(base), names, 1, .7); print(f'SKIPPED {base}: no such player' + (f'. Did you mean "{names[close[0]]}"?' if close else '')); continue
    slug = re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFD', n).encode('ascii', 'ignore').decode().lower()); r = crop(f, slug)
    if r == 'unreadable': print(f'SKIPPED {base}: the picture could not be read'); continue
    P[n] = {'f': slug + '.webp', 'by': 'Added by the site owner', 'lic': '', 'url': ''}; added += 1
    if r == 'no face': print(f'CHECK {n}: no face found, so the middle of the picture was used')
if added: open(js('photos.js'), 'w', encoding='utf8').write('// Player photos and their credits. Made by tools/fetch-photos.mjs and tools/add-photos.py.\nexport default ' + json.dumps(P, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + ';\n')
missing = sorted({v for v in names.values() if v not in P}); open(os.path.join(ROOT, 'my-photos', 'still-needed.txt'), 'w', encoding='utf8').write('\n'.join(missing) + '\n')
print(f'{added} added. {len(names) - len(missing)} of {len(names)} players have a photo. The rest are listed in my-photos/still-needed.txt')
