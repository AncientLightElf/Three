"""Expression atlas for the elf, painted over the frontal picture of her own face (1024 px = 16 cm).
2048 x 1024: two rows of four eye tiles (upper 60 % of the face), then two rows of four mouth tiles. Alpha marks what differs from the neutral face."""
import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import PchipInterpolator, splev, splprep
from scipy.ndimage import binary_dilation, gaussian_filter, map_coordinates

CX, CY, HALF = .03, 1.545, .08
S, SPLIT = 1024, 614
EYES = ("blink", "angry", "shy", "tease", "yandere", "happy", "soft", "pain")
MOUTHS = ("talk", "open", "smile", "smirk", "pout", "shout", "grin", "oh")
yy, xx = np.mgrid[:S, :S].astype(float)
LASH, SKIN, LIP = np.array([44, 26, 28.]), np.array([222, 168, 156.]), np.array([176, 62, 66.])
# upper lid, lower lid, both from the outer to the inner corner; iris centre
SIDE = dict(l=dict(top=[(92, 346), (150, 319), (228, 311), (300, 324), (354, 362)], low=[(92, 346), (140, 388), (205, 431), (275, 441), (332, 412), (354, 362)], iris=(276, 372), d=1),
            r=dict(top=[(936, 345), (900, 332), (836, 321), (762, 322), (700, 338), (652, 374)], low=[(936, 345), (892, 392), (832, 440), (756, 449), (690, 424), (652, 374)], iris=(772, 378), d=-1))


def mask(points, blur=0.):
    im = Image.new("L", (S, S)); ImageDraw.Draw(im).polygon([tuple(p) for p in points], fill=255); m = np.asarray(im) / 255.
    return gaussian_filter(m, blur) if blur else m


def curve(points, n=90):
    p = np.array(points, float); return np.array(splev(np.linspace(0, 1, n), splprep(p.T, s=0, k=min(3, len(p) - 1))[0])).T


def ribbon(points, width, blur=1.1):
    """tapered brush stroke; width(t) in pixels"""
    c = curve(points); t = np.linspace(0, 1, len(c)); d = np.gradient(c, axis=0); n = np.stack([-d[:, 1], d[:, 0]], 1) / (np.linalg.norm(d, axis=1)[:, None] + 1e-6); w = np.array([width(k) for k in t])[:, None] / 2
    return mask(np.r_[c + n * w, (c - n * w)[::-1]], blur)


def over(im, m, col): return im * (1 - m[..., None]) + np.asarray(col, float) * m[..., None]


def fill(im, hole, ok):
    """grow the clean skin around a hole into it"""
    a, w = np.zeros_like(im), np.zeros((S, S)); ok = ok & (hole < .02)
    for g, k in ((5, 1.), (14, 1e-2), (34, 1e-4), (90, 1e-6)): a += k * np.stack([gaussian_filter(im[..., c] * ok, g) for c in range(3)], -1); w += k * gaussian_filter(ok.astype(float), g)
    m = gaussian_filter(hole, 3.); return over(im, m, a / (w[..., None] + 1e-12))


def warp(im, dx, dy): return np.stack([map_coordinates(im[..., c], [yy - dy, xx - dx], order=1, mode="nearest") for c in range(3)], -1)


def build(pic):
    base = pic.astype(float)
    hair = np.maximum.reduce([mask([(318, 0), (332, 170), (386, 300), (530, 430), (592, 335), (655, 225), (705, 115), (742, 0)]), mask([(0, 0), (300, 0), (192, 178), (118, 292), (84, 330), (74, 520), (110, 660), (0, 1024)]), mask([(742, 0), (828, 168), (946, 330), (936, 430), (880, 560), (884, 660), (860, 1024), (1024, 1024), (1024, 0)])])
    face = (pic.sum(2) > 0) & (hair < .5); lum = base @ [.3, .59, .11]
    sockets = {k: mask([(p[0] + (p[0] - v["iris"][0]) * .10, p[1] - 14) for p in v["top"]] + [(p[0] + (p[0] - v["iris"][0]) * .08, p[1] + 14) for p in v["low"][::-1]]) for k, v in SIDE.items()}
    brows = np.maximum(mask([(176, 190), (346, 190), (352, 238), (170, 232)]), mask([(660, 198), (830, 200), (840, 246), (650, 250)]))
    skin = face & (lum > 105)
    bare = {k: fill(base, m, skin) for k, m in sockets.items()}                       # the face without that eye
    nobrow = lambda im: fill(im, brows, skin)

    def lid(im, k, amount, tilt=0., thick=15, colour=LASH):
        """lower the upper lid: amount 0..1 of the opening, tilt > 0 drops the inner end"""
        v = SIDE[k]; top, low = np.array(v["top"], float), np.array(v["low"], float); X = np.linspace(0, 1, 60); x0, x1 = top[0, 0], top[-1, 0]
        f = lambda c: PchipInterpolator(np.sort((c[:, 0] - x0) / (x1 - x0)), c[np.argsort((c[:, 0] - x0) / (x1 - x0)), 1])(X)
        a, b = f(top), f(low); y = a + (b - a) * np.clip(amount + tilt * (X - .45), 0, 1) - 2; x = x0 + (x1 - x0) * X
        cover = mask(np.r_[np.c_[x, a - 26], np.c_[x, y][::-1]], 1.2) * np.clip(sockets[k] * 2, 0, 1); im = over(im, cover, bare[k] * [.97, .90, .90])
        w = lambda t: thick * (.55 + .75 * np.sin(np.pi * min(1, t * .9 + .12))) * (1 - t ** 5 * .7); im = over(im, ribbon(np.c_[x, y][::6], w) * .95, colour)
        o = np.c_[x, y][0]; return over(im, ribbon([o + [26 * v["d"], 1], o + [2 * v["d"], -2], o + [-22 * v["d"], -13]], lambda t: 13 * (1 - t) + 1.5) * .9, colour)

    def closed(im, k, bow, y0=404, thick=13, slant=0.):
        """shut eye: bow > 0 hangs down (asleep), < 0 arches up (laughing)"""
        v = SIDE[k]; im = over(im, np.clip(sockets[k] * 2, 0, 1), bare[k]); x0, x1 = v["top"][0][0] + 12 * v["d"], v["top"][-1][0] - 6 * v["d"]; t = np.linspace(0, 1, 9); x = x0 + (x1 - x0) * t; y = y0 - 14 + bow * (1 - (2 * t - 1) ** 2) + slant * t
        im = over(im, gaussian_filter(ribbon(np.c_[x, y - 20], lambda q: 34 * np.sin(np.pi * q) + 2), 9) * .30, [196, 118, 118]); im = over(im, ribbon(np.c_[x, y], lambda q: thick * (.45 + .75 * np.sin(np.pi * min(1, q * .85 + .15)))) * .96, LASH)
        for q, l in ((.02, 24), (.12, 21), (.24, 16)):
            i = int(q * 8); p = np.array([x0 + (x1 - x0) * q, np.interp(q, t, y)]); im = over(im, ribbon([p, p + [-l * .55 * v["d"], l * .10 + (4 if bow > 0 else -8)], p + [-l * v["d"], (l * .35 if bow > 0 else -l * .7)]], lambda q: 6.5 * (1 - q) + .8, .9) * .9, LASH)
        return im

    def brow(im, k, inner, outer, arch=0., thick=12):
        v = SIDE[k]; a, b = ((186, 0), (372, 0)) if k == "l" else ((846, 0), (640, 0)); m = ((a[0] + b[0]) / 2, (inner + outer) / 2 - arch); return over(im, ribbon([(a[0], outer), m, (b[0], inner)], lambda t: thick * (.25 + .75 * t ** .6), 1.6) * .80, [128, 84, 66])

    def gaze(im, dx, dy, size=1., dull=0.):
        """move or shrink the iris inside the opening"""
        for k, v in SIDE.items():
            cx, cy = v["iris"]; r = 62; open_ = mask(np.r_[np.array(v["top"]) + [0, 9], np.array(v["low"])[::-1] - [0, 6]], 1.5); disc = lambda x, y, q: np.clip((q - np.hypot(xx - x, (yy - y) * .92)) / 3 + .5, 0, 1)
            white = np.array([232, 214, 200.]) * (.80 + .20 * np.clip((yy - cy + 50) / 70, 0, 1))[..., None]; out = over(im, open_, white); X, Y = cx + (xx - cx - dx) / size, cy + (yy - cy - dy) / size
            iris = np.stack([map_coordinates(base[..., c], [Y, X], order=1, mode="nearest") for c in range(3)], -1); g = iris @ [.3, .59, .11]
            if dull: iris = iris * (1 - dull) + dull * np.stack([g * .42 + 14, g * .52 + 16, g * .40 + 16], -1)
            iris = over(iris, np.clip((np.hypot(xx - cx - dx, (yy - cy - dy) * .92) - (r - 13) * size) / (12 * size), 0, 1) * .75, [22, 30, 20]); out = over(out, disc(cx + dx, cy + dy, r * size) * open_, iris); shade = np.clip(1 - (yy - np.interp(xx, *np.array(sorted(v["top"])).T.astype(float))) / 40, 0, 1) * .55; im = over(out, shade * open_, [60, 40, 38])
            im = over(im, ribbon(v["top"], lambda t: 15 * (.5 + .7 * np.sin(np.pi * min(1, t * .9 + .12)))) * .95, LASH)
        return im

    def blush(im, k, lines=True):
        for cx in (212, 812):
            m = np.exp(-(((xx - cx) / 105) ** 2 + ((yy - 512) / 46) ** 2)) * k; im = over(im, m, [232, 96, 98])
            if lines:
                for q in (-44, -15, 14, 43): im = over(im, ribbon([(cx + q + 9, 492), (cx + q, 512), (cx + q - 9, 534)], lambda t: 5 * np.sin(np.pi * t) + 1, 1.3) * .55 * min(1, k * 1.5), [198, 58, 66])
        return im

    E = {}
    E["blink"] = closed(closed(base, "l", 22), "r", 22)
    x = nobrow(base); x = brow(brow(x, "l", 276, 196, 6, 15), "r", 280, 204, 6, 15); x = lid(lid(x, "l", .24, .62, 18), "r", .24, .62, 18); E["angry"] = over(x, np.exp(-((xx - 505) / 400) ** 2 - ((yy - 300) / 60) ** 2) * .10, [160, 60, 60])
    x = nobrow(base); x = brow(brow(x, "l", 178, 232, -4, 10), "r", 184, 238, -4, 10); x = gaze(x, 26, 12); x = lid(lid(x, "l", .20, -.25, 13), "r", .20, -.25, 13); E["shy"] = blush(x, .74)
    x = nobrow(base); x = brow(brow(x, "l", 206, 200, 14, 11), "r", 214, 222, 8, 11); x = lid(x, "l", .36, .05, 16); x = closed(x, "r", 24, 402, 14); E["tease"] = blush(x, .42, False)
    x = nobrow(base); x = brow(brow(x, "l", 208, 206, 6, 10), "r", 214, 212, 6, 10); x = gaze(x, 0, 2, .56, .75); shade = np.clip((470 - yy) / 300, 0, 1) ** .8 * .62; x = over(x, shade, x * [.36, .32, .42]); E["yandere"] = blush(x, .34, False)
    x = nobrow(base); x = brow(brow(x, "l", 196, 208, 12, 10), "r", 202, 214, 12, 10); x = closed(closed(x, "l", -44, 424), "r", -44, 428); E["happy"] = blush(x, .36, False)
    E["soft"] = lid(lid(base, "l", .42, .05, 15), "r", .42, .05, 15)
    x = nobrow(base); x = brow(brow(x, "l", 262, 214, 0, 13), "r", 268, 220, 0, 13)
    for k in "lr":
        v = SIDE[k]; x = over(x, np.clip(sockets[k] * 2, 0, 1), bare[k]); a, b = v["top"][0][0] + 30 * v["d"], v["top"][-1][0] - 20 * v["d"]
        for y in (338, 430): x = over(x, ribbon([(a, y), ((a + b) / 2, (y + 386) / 2), (b, 386)], lambda t: 11 * (.35 + .65 * t), 1.1) * .95, LASH)
    E["pain"] = blush(x, .3, False)

    lips = mask([(352, 768), (392, 734), (450, 724), (560, 724), (612, 744), (640, 770), (600, 820), (540, 850), (460, 850), (396, 812)]); clean = fill(base, lips, skin & (yy > 690)); mx, my = 503, 772
    M = {}

    def cavity(im, w, h, up=0., teeth=0., tongue=True, drop=0., skew=0.):
        t = np.linspace(-1, 1, 41); top = my - 4 - up * t ** 2 - 5 * (1 - t ** 2) + skew * t; low = my - 4 - up * t ** 2 + h * (1 - np.abs(t) ** 2.3) + drop * (1 - t ** 2) + skew * t; X = mx + w * t
        ring = mask(np.r_[np.c_[X, top - 7], np.c_[X, low + 11][::-1]], 2.5); im = over(im, ring * .75, [206, 104, 104]); hole = mask(np.r_[np.c_[X, top], np.c_[X, low][::-1]], 1.2); im = over(im, hole, [84, 22, 30])
        if tongue: im = over(im, hole * np.clip(1.2 - np.hypot((xx - mx) / (w * .62), (yy - my - h * .98) / (h * .46)), 0, 1) ** .5, [206, 92, 98])
        if teeth: im = over(im, hole * mask(np.r_[np.c_[X * .94 + mx * .06, top - 3], np.c_[X * .90 + mx * .10, top + teeth * (1 - t ** 4)][::-1]], 1.), [244, 236, 228])
        im = over(im, ribbon(np.c_[X, top][::5], lambda q: 5.5 * np.sin(np.pi * q) + 1.5) * .9, [122, 36, 42]); return over(im, ribbon(np.c_[X[6:-6], low[6:-6] + 12][::4], lambda q: 8 * np.sin(np.pi * q), 4) * .35, [250, 204, 196])

    def bend(up_l, up_r, wide=1., mid=0.):
        """move the painted lips: corners up, width, centre"""
        q = (xx - mx) / 130; r = np.exp(-(((xx - mx) / 172) ** 4 + ((yy - 780) / 62) ** 4)); dy = -(np.where(q < 0, up_l, up_r) * np.clip(np.abs(q), 0, 1.3) ** 1.8 + mid * (1 - np.clip(np.abs(q), 0, 1) ** 2)); return warp(base, (xx - mx) * (1 - 1 / wide) * r, dy * r)
    M["talk"] = cavity(clean, 62, 30, 4, 8); M["open"] = cavity(clean, 78, 58, 10, 13); M["smile"] = bend(34, 34, 1.10, -4); M["smirk"] = bend(6, 44, 1.06, -2); M["pout"] = bend(-16, -16, .74, 6)
    x = cavity(clean, 88, 60, -12, 15, True, 4); M["shout"] = over(x, mask([(mx - 60, my + 2), (mx - 48, my + 5), (mx - 53, my + 24)], .9) + mask([(mx + 48, my + 5), (mx + 60, my + 2), (mx + 53, my + 24)], .9), [246, 240, 232]); M["grin"] = cavity(clean, 104, 34, 30, 22, False); M["oh"] = cavity(clean, 34, 34, 0, 0)

    def cut(im, y0, y1):
        d = np.abs(im - base).max(2) > 2.5; a = np.clip(gaussian_filter(binary_dilation(d, iterations=5).astype(float), 5) * 1.5, 0, 1) * gaussian_filter((hair < .5).astype(float), 1.2) * (pic.sum(2) > 0); edge = np.clip(np.minimum(yy - y0, y1 - 1 - yy) / 6 + (y0 == 0) * 9 * (yy < 300) + (y1 == S) * 9 * (yy > 800), 0, 1)
        return Image.fromarray(np.dstack([im, a * edge * 255])[y0:y1].clip(0, 255).astype(np.uint8), "RGBA").resize((512, (y1 - y0) // 2), Image.LANCZOS)
    out = Image.new("RGBA", (2048, 1024))
    for i, k in enumerate(EYES): out.paste(cut(E[k], 0, SPLIT), (i % 4 * 512, i // 4 * 307))
    for i, k in enumerate(MOUTHS): out.paste(cut(M[k], SPLIT, S), (i % 4 * 512, SPLIT + i // 4 * 205))
    build.faces = {**E, **M}; return out


if __name__ == "__main__":
    import sys
    p = np.asarray(Image.open(sys.argv[1]).convert("RGB")); build(p); f = build.faces; m = dict(zip(EYES, ("talk", "shout", "pout", "smirk", "grin", "smile", "open", "oh")))
    row = [Image.fromarray(np.r_[f[e][:SPLIT], f[m[e]][SPLIT:]].clip(0, 255).astype(np.uint8)).resize((440, 440)) for e in EYES]; s = Image.new("RGB", (1760, 880)); [s.paste(r, (i % 4 * 440, i // 4 * 440)) for i, r in enumerate(row)]; s.save(sys.argv[2])
