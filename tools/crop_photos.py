# Usage: python tools/crop_photos.py <raw folder>. Cuts each photo to a 360 x 440 portrait around the face (finding a face, not recognising anyone).
import sys, os, glob, cv2, numpy as np
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'players'); W, H = 360, 440
CASC = [cv2.CascadeClassifier(cv2.data.haarcascades + n) for n in ('haarcascade_frontalface_alt2.xml', 'haarcascade_profileface.xml')]

def crop(src, name):
    """Saves public/players/<name>.webp. Returns 'ok', 'no face' (centre crop used) or 'unreadable'."""
    im = cv2.imdecode(np.fromfile(src, np.uint8), cv2.IMREAD_COLOR)
    if im is None: return 'unreadable'
    h, w = im.shape[:2]; g = cv2.equalizeHist(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)); best = None
    for c in CASC:
        d = [b for b in c.detectMultiScale(g, 1.08, 6, minSize=(max(24, w // 14),) * 2) if b[1] + b[3] / 2 < h * .72]
        if len(d): best = max(d, key=lambda b: b[2] * b[3]); break
    if best is not None: x, y, fw, fh = best; cx, ch = x + fw / 2, fh * 2.7; cw = ch * W / H; top = y - fh * .75
    else: cw = min(w, h * W / H) * .8; ch = cw * H / W; cx = w / 2; top = 0
    k = min(1, w / cw, h / ch); cw *= k; ch *= k; left = min(max(cx - cw / 2, 0), w - cw); top = min(max(top, 0), h - ch)
    o = cv2.resize(im[int(top):int(top + ch), int(left):int(left + cw)], (W, H), interpolation=cv2.INTER_AREA if cw > W else cv2.INTER_CUBIC)
    os.makedirs(OUT, exist_ok=True); cv2.imencode('.webp', o, [cv2.IMWRITE_WEBP_QUALITY, 80])[1].tofile(os.path.join(OUT, name + '.webp'))
    return 'ok' if best is not None else 'no face'

if __name__ == '__main__':
    for f in sorted(glob.glob(os.path.join(sys.argv[1], '*.*'))):
        r = crop(f, os.path.splitext(os.path.basename(f))[0])
        if r != 'ok': print(r, os.path.basename(f))
