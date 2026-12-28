# Usage: python tools/make_emoji.py <folder with Microsoft Fluent 3D emoji PNGs>
# Player pictures for people without a photo: Fluent 3D heads (MIT licence) with dark hair and a shaded jersey in team colours.
import sys, os, cv2, numpy as np
SRC, OUT = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'emoji'); os.makedirs(OUT, exist_ok=True)
TEAMS = dict(CSK=('f7c815', '14213d'), MI=('1450a3', 'ffffff'), RCB=('c8202f', '15151c'), KKR=('4b2a80', 'e8c15a'), SRH=('ee6a1f', '1c1005'), RR=('e0418f', '23408e'), DC=('2566c9', 'd9322e'), PBKS=('b3202d', 'e9e2d2'), GT=('24375c', 'd9b765'), LSG=('24a6c4', 'f08a24'), NONE=('56659a', 'e8ecf8'))
HEADS = [('man', 'man_bald'), ('man_beard', 'man_bald'), ('man_curly_hair', 'man_bald'), ('person', 'person_bald'), ('person_beard', 'person_bald'), ('person_curly_hair', 'person_bald')]
S = 2; W, H = 360 * S, 440 * S; rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (4, 2, 0)], float) / 255
load = lambda n: cv2.imread(os.path.join(SRC, n + '.png'), cv2.IMREAD_UNCHANGED).astype(float) / 255

def holes(m, most):                        # close small gaps such as highlights, but never the face
    n, lab, st, _ = cv2.connectedComponentsWithStats(1 - m)
    for i in range(1, n):
        if st[i, 4] < most: m[lab == i] = 1
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    for i in range(1, n):
        if st[i, 4] < 150: m[lab == i] = 0
    return m

def head(name, bald, tone):
    a, b, kind = load(name), load(bald), name.split('_')[0]; far = lambda x, y: np.abs(x[..., :3] * x[..., 3:] - y[..., :3] * y[..., 3:]).max(2) + np.abs(x[..., 3] - y[..., 3]); close = lambda m, k=5: cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
    if 'curly' in name: m = holes(close(far(a, b) > .055), 400)
    else:                                  # the white-haired twin differs only in its hair (and eyebrows)
        d = far(load(kind), load(kind + '_white_hair')) > .10; free = far(load(kind), b) > .03; row = np.arange(256)[:, None] / 256; colm = np.arange(256)[None, :] / 256; face = (row > .36) & (colm > .245) & (colm < np.where(row > .41, .83, .765)); m = holes(close(d & (free | (row < .3)) & ~face & (row < .62)), 900)
        if 'beard' in name:                # the beard is redder than the skin under it
            ratio = lambda x: x[..., 1] / np.maximum(x[..., 2], .05); m |= holes(close((ratio(a) < ratio(b) - .07) & (row > .42) & (a[..., 3] > .5) & (a[..., 1] > .13), 3), 60)
    m = cv2.dilate(m, np.ones((3, 3), np.uint8)); m = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.0)[..., None]; col = a[..., :3]; lum = col @ np.array([.114, .587, .299]); inside = lum[m[..., 0] > .8]; lo, hi = np.percentile(inside, 3), np.percentile(inside, 99.5)
    t = np.clip((lum - lo) / (hi - lo), 0, 1.15)[..., None]; dark = tone * (.32 + 1.0 * t) + np.array([.62, .72, .85]) * (t ** 5) * .3
    brow = ((col[..., 2] - col[..., 1] > .24) & (col[..., 1] < .55)).astype(np.float32); yy = np.arange(256) / 256; brow[(yy < .33) | (yy > .47)] = 0; brow = cv2.GaussianBlur(brow, (0, 0), .8)[..., None] * (1 - m)
    out = col * (1 - m) + dark * m; out = out * (1 - brow) + (tone * (.55 + .5 * lum[..., None])) * brow; return np.dstack([np.clip(out, 0, 1), a[..., 3]])

def clay(mask, color, depth, gloss=.32):   # a soft, rounded, lit solid from a flat shape
    d = cv2.distanceTransform((mask > .5).astype(np.uint8), cv2.DIST_L2, 5); u = np.clip(d / depth, 0, 1); z = cv2.GaussianBlur(np.sqrt(1 - (1 - u) ** 2) * depth, (0, 0), depth * .12)
    gy, gx = np.gradient(z); n = np.dstack([-gx, -gy, np.ones_like(z)]); n /= np.linalg.norm(n, axis=2, keepdims=True); L = np.array([-.42, -.62, .66]); L /= np.linalg.norm(L); dif = np.clip(n @ L, 0, 1); h = L + [0, 0, 1]; h /= np.linalg.norm(h); sp = np.clip(n @ h, 0, 1) ** 26; rim = np.clip(n @ np.array([.8, .1, .3]), 0, 1) ** 3
    return np.clip(color * (.42 + .72 * dif)[..., None] + sp[..., None] * gloss + rim[..., None] * color * .25, 0, 1)

def over(base, col, a): a = np.clip(a, 0, 1)[..., None]; base[:] = base * (1 - a) + col * a
poly = lambda pts: cv2.GaussianBlur(cv2.fillPoly(np.zeros((H, W), np.float32), [np.array(pts, np.int32) * S], 1.), (0, 0), 1.1)
def curve(ps, n=30):   # cubic segments
    out = []
    for p0, p1, p2, p3 in ps:
        for t in np.linspace(0, 1, n): out.append(((1 - t) ** 3 * np.array(p0) + 3 * (1 - t) ** 2 * t * np.array(p1) + 3 * (1 - t) * t * t * np.array(p2) + t ** 3 * np.array(p3)))
    return out
BODY = curve([((18, 470), (22, 372), (62, 334), (132, 318)), ((132, 318), (160, 344), (200, 344), (228, 318)), ((228, 318), (298, 334), (338, 372), (342, 470))])
NECK = curve([((140, 262), (140, 300), (138, 318), (128, 324)), ((128, 324), (156, 362), (204, 362), (232, 324)), ((232, 324), (222, 318), (220, 300), (220, 262))])
LEFT, RIGHT = [(126, 312), (178, 372), (150, 398), (108, 330)], [(234, 312), (182, 372), (210, 398), (252, 330)]
yy, xx = np.mgrid[0:H, 0:W].astype(float); heads = {}
for i, (n, b) in enumerate(HEADS): heads[i] = head(n, b, [np.array([.10, .13, .21]), np.array([.07, .08, .13]), np.array([.13, .19, .31])][i % 3])
nk = poly(NECK); NK = clay(nk, np.array([.13, .66, .98]), 34 * S, .1) * .9; size, x0, y0 = 268 * S, (W - 268 * S) // 2, 46 * S
for i in heads:                            # place each head once
    full = np.zeros((H, W, 4)); full[y0:y0 + size, x0:x0 + size] = cv2.resize(heads[i], (size, size), interpolation=cv2.INTER_CUBIC); heads[i] = (full, cv2.GaussianBlur(np.roll(full[..., 3], 15 * S, 0), (0, 0), 9 * S))
for team, (c1, c2) in TEAMS.items():
    c, trim = rgb(c1), rgb(c2); r = np.sqrt(((xx - W * .5) / (W * .75)) ** 2 + ((yy - H * .36) / (H * .66)) ** 2); g = np.clip(1 - r, 0, 1)[..., None] ** 1.2
    bg = np.array([.14, .075, .045]) * (1 - g * .75) + (c * .62 + .06) * g * .85
    b = poly(BODY); stripe = np.clip(1 - np.abs(np.abs(xx / S - 180) - (118 + (yy / S - 330) * .12)) / 5.5, 0, 1); shirt = np.where((stripe > .3)[..., None], trim, c)
    im0 = bg.copy(); over(im0, np.zeros(3), cv2.GaussianBlur(b, (0, 0), 16 * S) * .35); over(im0, clay(b, shirt, 58 * S, .22), b); over(im0, NK, nk); collar = [(poly(p), clay(poly(p), trim, 13 * S, .2)) for p in (LEFT, RIGHT)]
    for i, (full, drop) in heads.items():
        im = im0.copy(); over(im, c * .12, drop * np.maximum(b, nk) * .62)
        for q, k in collar: over(im, np.zeros(3), cv2.GaussianBlur(np.roll(q, 5 * S, 0), (0, 0), 5 * S) * b * .4); over(im, k, q)
        over(im, np.clip(full[..., :3], 0, 1), full[..., 3]); o = cv2.resize((np.clip(im, 0, 1) * 255).astype(np.uint8), (360, 440), interpolation=cv2.INTER_AREA); cv2.imencode('.webp', o, [cv2.IMWRITE_WEBP_QUALITY, 88])[1].tofile(os.path.join(OUT, f'{team}-{i}.webp'))
open(os.path.join(OUT, 'LICENSE.txt'), 'w').write('Heads from Fluent Emoji, Copyright (c) Microsoft Corporation, MIT License (https://github.com/microsoft/fluentui-emoji). Hair recoloured, jersey added.\n\n' + open(os.path.join(SRC, 'LICENSE')).read())
