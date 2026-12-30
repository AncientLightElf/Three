"""World Tree, throne hall and the elven city -> one GLB each.   usage: python elven.py <outdir>"""
import math
import random
from kit import Kit, Matrix, V
from mathutils import noise

TAU = math.tau
random.seed(5)
P3 = lambda r, a, z: V((math.cos(a) * r, math.sin(a) * r, z))


def bez(pts, n):
    """Catmull-Rom through points"""
    q = [V(p) for p in pts]; q = [q[0] * 2 - q[1]] + q + [q[-1] * 2 - q[-2]]; out = []
    for i in range(n + 1):
        t = i / n * (len(q) - 3); k = min(int(t), len(q) - 4); t -= k; a, b, c, d = q[k:k + 4]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def tube(k, pts, rad, mat, n=9, seg=16, rough=.0, sd=0., flat=1., twist=0., uvs=.5):
    """organic limb: parallel-transported rings with longitudinal ridges"""
    P = bez(pts, seg); T = [(P[min(i + 1, seg)] - P[max(i - 1, 0)]).normalized() for i in range(seg + 1)]
    u = T[0].orthogonal().normalized(); rings = []; acc = 0; L = [0]
    for i in range(1, seg + 1): acc += (P[i] - P[i - 1]).length; L.append(acc)
    for i in range(seg + 1):
        u = (u - T[i] * u.dot(T[i])).normalized(); v = T[i].cross(u); r = rad(i / seg); ring = []
        for j in range(n):
            a = j * TAU / n + twist * i / seg; d = u * math.cos(a) + v * math.sin(a) * flat
            f = 1 + rough * (.55 * math.sin(a * 5 + sd + i * .13) + .45 * math.sin(a * 9 + sd * 2 - i * .2)) + rough * 1.2 * noise.noise(V((math.cos(a) * 1.6 + sd, math.sin(a) * 1.6, L[i] / max(2., r * 5))))
            ring.append(P[i] + d * r * f)
        rings.append(ring)
    vs = [[k.bm.verts.new(p) for p in r] for r in rings]; r0 = max(.4, rad(.3)); from kit import MATS; m = MATS.index(mat)
    for i in range(seg):
        for j in range(n):
            j2 = (j + 1) % n; f = k.bm.faces.new((vs[i][j], vs[i][j2], vs[i + 1][j2], vs[i + 1][j])); f.material_index = m; f.smooth = True
            U = [(j / n * TAU * r0, L[i]), ((j + 1) / n * TAU * r0, L[i]), ((j + 1) / n * TAU * r0, L[i + 1]), (j / n * TAU * r0, L[i + 1])]
            for l, t in zip(f.loops, U): l[k.uv].uv = (t[0] * uvs, t[1] * uvs)
    return P


def ribbon(k, pts, w, mat, th=.04, seg=20, up=V((0, 0, 1))):
    P = bez(pts, seg)
    for a, b in zip(P, P[1:]):
        d = b - a
        if d.length > 1e-4: k.beam(a - d * .03, b + d * .03, w, th, mat)


def ogive(k, a, b, h, w, mat, d=None, seg=7, trim=None):
    """pointed arch between two ground points"""
    a, b = V(a), V(b); m = (a + b) / 2; top = m + V((0, 0, h)); up = V((0, 0, 1))
    for p in (a, b):
        q = [p, p.lerp(top, .33) + (p - m) * .20, p.lerp(top, .7) + (p - m) * .13, top]; c = bez(q, seg)
        for x, y in zip(c, c[1:]):
            e = (y - x); k.beam(x - e * .04, y + e * .04, w, d or w, mat)
            if trim: k.beam(x - e * .02 - V((0, 0, w * .56)), y + e * .02 - V((0, 0, w * .56)), w * .35, .05, trim)


def tracery(k, c, w, h, rz, glass=True, mat="wood"):
    """gothic window: glass, two lancets, a vesica and gilded tips"""
    M = Matrix.Translation(c) @ Matrix.Rotation(rz, 4, "Z"); P = lambda x, z, y=0.: M @ V((x, y, z)); n = 10
    arc = lambda s, W, H, z0: [(s * W * (1 - (i / n) ** 2.2), z0 + H * (i / n) ** .85) for i in range(n + 1)]
    L, R = arc(-1, w / 2, h * .42, h * .58), arc(1, w / 2, h * .42, h * .58)
    if glass:
        for i in range(n): k.face([P(*L[i]), P(*R[i]), P(*R[i + 1]), P(*L[i + 1])][:4 if i < n - 1 else 3], "paper", uvs=[(0, .5), (1, .5), (1, .6), (0, .6)][:4 if i < n - 1 else 3])
        k.face([P(-w / 2, 0), P(w / 2, 0), P(w / 2, h * .58), P(-w / 2, h * .58)], "paper", uvs=[(0, 0), (1, 0), (1, .5), (0, .5)])
    for A in (L, R):
        for p, q in zip(A, A[1:]): k.beam(P(*p), P(*q), .22, .28, mat)
    for x in (-w / 2, w / 2): k.beam(P(x, 0), P(x, h * .58), .24, .3, mat)
    k.beam(P(0, 0), P(0, h * .55), .10, .14, mat); k.beam(P(-w / 2, .05), P(w / 2, .05), .26, .36, mat); k.beam(P(-w / 2, h * .3), P(w / 2, h * .3), .07, .10, mat)
    for s in (-1, 1): ogive(k, P(s * w / 2 * .98, h * .42), P(0, h * .42), h * .24, .08, mat, seg=4)
    ribbon(k, [P(0, h * .60), P(-w * .17, h * .74), P(0, h * .9)], .07, "gold", .07, 6); ribbon(k, [P(0, h * .60), P(w * .17, h * .74), P(0, h * .9)], .07, "gold", .07, 6)


def finial(k, p, s=1., mat="gold"):
    k.lathe(p, [(.16 * s, 0), (.22 * s, .10 * s), (.10 * s, .2 * s), (.20 * s, .36 * s), (.16 * s, .5 * s), (.05 * s, .74 * s), (0, 1.0 * s)], mat, 10)


def post(k, p, h=1.15, w=.42):
    p = V(p); k.box(p + V((0, 0, h / 2)), (w, w, h), "stone"); k.box(p + V((0, 0, h + .05)), (w + .12, w + .12, .12), "stone"); k.box(p + V((0, 0, .08)), (w + .1, w + .1, .16), "stone"); finial(k, p + V((0, 0, h + .1)), .62)


def rail(k, a, b, posts=True, h=1.05, step=3.):
    """balustrade: stone posts, dark wood hand rail and interlaced tracery"""
    a, b = V(a), V(b); L = (b - a).length; n = max(1, round(L / step)); d = (b - a) / n; up = V((0, 0, 1))
    for i in range(n + 1):
        if posts: post(k, a + d * i)
    for i in range(n):
        p, q = a + d * i, a + d * (i + 1); k.beam(p + up * h, q + up * h, .2, .13, "wood"); k.beam(p + up * .16, q + up * .16, .13, .1, "wood"); m = max(2, round(d.length / .62))
        for j in range(m):
            x, y = p + d * (j / m), p + d * ((j + 1) / m); c = (x + y) / 2
            for A, B in ((x, y), (y, x)): ribbon(k, [A + up * .2, A.lerp(c, .25) + up * .62, c.lerp(B, .15) + up * (h - .05)], .045, "wood", .05, 4)
        if i % 2 == 0: pass


def lamp(k, p, s=1.):
    """hanging gilded lantern, p = hook"""
    p = V(p); k.cyl(p, p - V((0, 0, .5 * s)), .02, .02, "gold", 5, False); c = p - V((0, 0, 1.25 * s)); n = 6
    k.lathe(c, [(.26 * s, .42 * s), (.30 * s, .46 * s), (.10 * s, .66 * s), (.04 * s, .8 * s)], "gold", n); k.lathe(c, [(.22 * s, -.44 * s), (.31 * s, .42 * s)], "glow_warm", n); k.lathe(c, [(0, -.78 * s), (.06 * s, -.62 * s), (.24 * s, -.46 * s), (.24 * s, -.42 * s)], "gold", n)
    for i in range(n): a = i * TAU / n; k.beam(c + P3(.23 * s, a, -.44 * s), c + P3(.32 * s, a, .43 * s), .03 * s, .03 * s, "gold")


def banner(k, p, w, h, rz=0.):
    """green banner with a gilded tree; hangs from p"""
    M = Matrix.Translation(p) @ Matrix.Rotation(rz, 4, "Z"); P = lambda x, z, y=0.: M @ V((x, y, z)); n = 5
    for i in range(n): z0, z1 = -h * .8 * i / n, -h * .8 * (i + 1) / n; k.face([P(-w / 2, z1), P(w / 2, z1), P(w / 2, z0), P(-w / 2, z0)], "banner")
    k.face([P(-w / 2, -h * .8), P(0, -h), P(w / 2, -h * .8)], "banner"); k.beam(P(-w / 2 - .1, .03), P(w / 2 + .1, .03), .07, .07, "gold")
    for y in (-.03, .03):
        ribbon(k, [P(-w / 2 + .05, 0, y), P(-w / 2 + .05, -h * .78, y), P(0, -h * .95, y), P(w / 2 - .05, -h * .78, y), P(w / 2 - .05, 0, y)], .035, "gold", .015, 24)
        ribbon(k, [P(0, -h * .72, y), P(0, -h * .22, y)], .05, "gold", .015, 5)
        for s in (-1, 1):
            for j in range(4): z = -h * (.62 - .09 * j); ribbon(k, [P(0, z, y), P(s * w * .2, z + h * .02, y), P(s * w * (.32 - .045 * j), z + h * .12, y)], .032, "gold", .015, 6)


def inlay(k, r, z=.012, w=.14):
    """gilded tree emblem set into paving, radius r"""
    ring = lambda R, ww, n=72: [k.face([P3(R - ww, i * TAU / n, z), P3(R, i * TAU / n, z), P3(R, (i + 1) * TAU / n, z), P3(R - ww, (i + 1) * TAU / n, z)], "gold") for i in range(n)]
    ring(r, w * 1.4); ring(r * .90, w * .7); strip = lambda pts, ww, n=16: flat(k, bez(pts, n), ww, z)
    for i in range(24): a = i * TAU / 24; b = a + TAU / 24; strip([P3(r * .91, a, 0), P3(r * .965, (a + b) / 2, 0), P3(r * .985, b, 0)], w * .5, 5); strip([P3(r * .985, a, 0), P3(r * .94, (a + b) / 2, 0), P3(r * .91, b, 0)], w * .5, 5)
    strip([(0, -r * .84, 0), (0, -r * .2, 0), (0, r * .78, 0)], w * 1.6)
    for s in (-1, 1):
        for j in range(5): y = -r * .28 + j * r * .19; e = r * (.68 - .11 * j); strip([(0, y, 0), (s * e * .45, y + r * .05, 0), (s * e * .92, y + r * (.26 - .01 * j), 0), (s * e * .70, y + r * .38, 0)], w)
        for j in range(3): strip([(0, -r * (.5 + .1 * j), 0), (s * r * (.2 + .08 * j), -r * (.62 + .05 * j), 0), (s * r * (.42 + .06 * j), -r * (.58 + .07 * j), 0)], w * .8)


def flat(k, P, w, z):
    pr = None
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]); d = V((-d.y, d.x, 0)); d = d.normalized() * w / 2 if d.length > 1e-6 else V((w / 2, 0, 0)); c = (V((p.x + d.x, p.y + d.y, z)), V((p.x - d.x, p.y - d.y, z)))
        if pr: k.face([pr[0], pr[1], c[1], c[0]], "gold")
        pr = c


def planter(k, c, r=1.3):
    k.lathe(c, [(r * .8, 0), (r, .1), (r, .6), (r * 1.06, .62), (r * 1.06, .74), (r * .88, .74), (r * .86, .6), (0, .62)], "stone", 20); k.lathe(c, [(r * 1.075, .64), (r * 1.075, .70)], "gold", 20)


def spire(k, c, r, h, n=8):
    c = V(c); k.lathe(c, [(r * 1.22, -.3), (r * 1.22, 0), (r * .92, h * .12), (r * .52, h * .42), (r * .22, h * .76), (.05, h)], "roof", n); k.lathe(c, [(r * 1.3, -.36), (r * 1.3, -.18)], "gold", n); finial(k, c + V((0, 0, h * .97)), max(.7, r * .55))


def tower(k, c, r, h, sp, n=8, mat="stone"):
    c = V(c); k.lathe(c, [(r * 1.35, -4), (r * 1.35, .6), (r * 1.08, 1.6), (r, 3), (r * .92, h * .72), (r * 1.18, h * .78), (r * 1.22, h * .8), (r * 1.0, h * .8), (r * .96, h)], mat, n)
    for i in range(n):
        a = (i + .5) * TAU / n; k.beam(c + P3(r * 1.2, a, 0), c + P3(r * .98, a, h * .75), .28, .34, mat)
        if i % 2 == 0: tracery(k, c + P3(r * .93 * math.cos(math.pi / n) + .06, a + TAU / n / 2, h * .82), r * .5, h * .15, a + TAU / n / 2 + math.pi / 2); (h > 16) and tracery(k, c + P3(r * .955 * math.cos(math.pi / n) + .06, a + TAU / n / 2, h * .42), r * .42, h * .2, a + TAU / n / 2 + math.pi / 2)
        finial(k, c + P3(r * 1.12, a, h * .8), .5)
    spire(k, c + V((0, 0, h)), r, sp, n)


def swept(k, x0, x1, y, w, z, h, mat="roof", over=1.2):
    """steep gable roof with up-swept eaves, ridge along x"""
    n, m = 14, 8; X = lambda i: x0 - over + (x1 - x0 + 2 * over) * i / n
    def p(i, j, s, t=0.): v = j / m; x = X(i); e = abs(2 * i / n - 1) ** 3; return V((x + (1 if i > n / 2 else -1) * e * .9 * v * .4, y + s * (w / 2 + over) * v, z + h * (1 - v) ** 1.45 + .55 * e + .5 * v ** 4 - t))
    for s in (-1, 1):
        for i in range(n):
            for j in range(m):
                q = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]; q = q if s < 0 else q[::-1]; sl = math.hypot(w / 2, h); k.face([p(a, b, s) for a, b in q], mat, True, [(X(a) * .6, b / m * sl * .6) for a, b in q]); k.face([p(a, b, s, .2) for a, b in q[::-1]], "woodDark")
        for i in (0, n):
            for j in range(m): k.beam(p(i, j, s, .08), p(i, j + 1, s, .08), .16, .42, "wood"); k.beam(p(i, j, s, -.13), p(i, j + 1, s, -.13), .08, .06, "gold")
    for i in range(n): k.beam(p(i, 0, 1), p(i + 1, 0, 1), .26, .26, "wood")
    for i in (0, n): finial(k, p(i, 0, 1), 1.5)


def hall():
    """riverside gallery: stone arcade below, timbered gothic hall with cross gables above. 24 x 11 m"""
    k = Kit("elven_hall"); W, D = 12., 5.5; H = 5.2
    k.box((0, 0, -1.2), (25.6, 13.4, 2.6), "stone"); k.box((0, 1.4, H / 2), (23.2, 7.4, H), "plaster")
    for i in range(7):
        x = -W + i * 4
        for y in (-D - .5,): k.lathe((x, y, 0), [(.5, 0), (.5, .4), (.34, .6), (.3, 3.0), (.5, 3.5), (.5, 3.7)], "stone", 10)
        if i < 6: ogive(k, (x, -D - .5, 3.4), (x + 4, -D - .5, 3.4), 1.7, .34, "wood", .5, trim="gold"); tracery(k, (x + 2, -2.36, .5), 2.4, 3.9, 0); (i % 2) and lamp(k, (x + 2, -D + .6, 4.9), .8)
    k.box((0, -.5, H + .15), (25.4, 13., .34), "wood"); rail(k, (-12.4, -6.6, H + .3), (12.4, -6.6, H + .3), False)
    k.box((0, .8, H + .3 + 1.7), (22.4, 8.2, 3.4), "plaster")
    for i in range(6): x = -W + 2 + i * 4; tracery(k, (x, -3.36, H + .5), 2.9, 3.9, 0); tracery(k, (x, 4.96, H + .5), 2.9, 3.6, math.pi)
    for i in range(7): x = -W + .6 + i * 3.8; k.beam((x, -3.4, H + .3), (x, -3.4, H + 4.1), .3, .34, "wood")
    swept(k, -11.4, 11.4, .8, 9.6, H + 3.8, 5.0)
    for x in (-6., 6.):  # cross gables
        for s in (-1, 1): k.face([V((x + s * 3.2, -4.4, H + 3.6)), V((x + s * 3.6, -4.9, H + 3.5)), V((x, -4.9, H + 8.1)), V((x, .8, H + 8.1))][::s], "roof"); k.beam((x + s * 3.7, -4.95, H + 3.3), (x, -4.95, H + 8.2), .22, .4, "wood"); k.beam((x + s * 3.75, -5.05, H + 3.45), (x, -5.05, H + 8.36), .08, .08, "gold")
        k.face([V((x - 3.1, -4.3, H + 3.5)), V((x + 3.1, -4.3, H + 3.5)), V((x, -4.3, H + 7.6))], "plaster"); tracery(k, (x, -4.4, H + 3.4), 2.6, 3.2, 0); finial(k, (x, -4.95, H + 8.2), 1.4)
    for x in (-10, -2, 2, 10): banner(k, (x, -6.9, H - .1), .9, 3.2)
    return k


def cathedral():
    """palace at the foot of the World Tree, faces -Y"""
    k = Kit("elven_cathedral"); k.box((0, 6, -2), (66, 26, 4.4), "stone")
    k.box((0, 8, 6), (15, 20, 12), "stone"); swept(k, -9.5, 9.5, 8, 15, 12, 10, over=.8)
    tower(k, (0, -2.2, 0), 4.4, 20, 17); ogive(k, (-3.6, -7.0, 0), (3.6, -7.0, 0), 9, .7, "stone", 1.2, trim="gold"); ogive(k, (-2.6, -6.9, 0), (2.6, -6.9, 0), 7.2, .5, "wood", .9)
    k.face([V((-2.4, -6.55, 0)), V((2.4, -6.55, 0)), V((2.2, -6.55, 4)), V((0, -6.55, 6.8)), V((-2.2, -6.55, 4))], "paper", uvs=[(0, 0), (1, 0), (1, .6), (.5, 1), (0, .6)])
    for s in (-1, 1):
        for i in range(4):
            x = s * (8 + i * 6.4); h = 9.5 - i * 1.3; k.box((s * (10.8 + i * 6.4), 8, h / 2), (6.6, 13 - i, h), "stone"); swept(k, min(x, x + s * 6), max(x, x + s * 6), 8, 12.4 - i, h, 5.2 - .5 * i, over=.3)
            tracery(k, (s * (10.8 + i * 6.4), 1.4 + i * .5, .8), 3.6, h * .8, 0); tower(k, (s * (7.8 + i * 6.4), 1.2 + i * .5, 0), 1.15 - .08 * i, h + 5 - i * .6, 7.5 - i * .7, 6)
            k.beam((s * (7.8 + i * 6.4), 1, h * .9), (s * (6.2 + i * 6.4), 5, h + 3), .4, .7, "stone")
        tower(k, (s * 33.6, 4, 0), 2.5, 17, 11); tower(k, (s * 8.6, 16, 0), 2.1, 22, 13)
    rail(k, (-32, -6.2, .2), (-7, -6.2, .2)); rail(k, (7, -6.2, .2), (32, -6.2, .2))
    for s in (-1, 1): banner(k, (s * 5.2, -7., 9.6), 1.5, 5.5)
    return k


def belfry():
    k = Kit("elven_tower"); tower(k, (0, 0, 0), 2.7, 24, 10); k.lathe((0, 0, 0), [(3.6, 11.2), (4.6, 12.4), (4.6, 12.7), (2.5, 12.7)], "stone", 16)
    for i in range(10): a, b = i * TAU / 10, (i + 1) * TAU / 10; rail(k, P3(4.4, a, 12.7), P3(4.4, b, 12.7), False, .95)
    return k


def bridge():
    """stone and timber arched bridge, 34 m along Y, 6 m wide"""
    k = Kit("elven_bridge"); n = 24; L = 17.; H = 2.3; z = lambda y: H * (1 - (y / L) ** 2); w = 3.
    for i in range(n):
        a, b = -L + 2 * L * i / n, -L + 2 * L * (i + 1) / n; A, B = z(a), z(b); lo = lambda y: -4.2 + (z(y) + 3.4) * max(0, 1 - (abs(abs(y) - 7.2) / 6.6) ** 2.2) if abs(abs(y) - 7.2) < 6.6 else -5.5
        k.face([V((-w, a, A)), V((w, a, A)), V((w, b, B)), V((-w, b, B))], "paving"); k.face([V((-w, b, lo(b))), V((w, b, lo(b))), V((w, a, lo(a))), V((-w, a, lo(a)))], "stone")
        for s in (-1, 1): q = [V((s * w, a, lo(a))), V((s * w, b, lo(b))), V((s * w, b, B)), V((s * w, a, A))]; k.face(q[::s], "stone"); k.beam((s * (w + .08), a, A - .12), (s * (w + .08), b, B - .12), .3, .34, "stone"); k.beam((s * (w + .1), a, lo(a) + .16), (s * (w + .1), b, lo(b) + .16), .22, .34, "wood") if abs(abs((a + b) / 2) - 7.2) < 6.4 else None
    for i in range(12):
        a, b = -L + 2 * L * i / 12, -L + 2 * L * (i + 1) / 12
        for s in (-1, 1): rail(k, (s * (w - .15), a, z(a)), (s * (w - .15), b, z(b)))
    return k


def stair():
    """grand stair: 36 m rise over 78 m, three landings; origin at the foot, climbs towards +Y"""
    k = Kit("elven_stair"); R, L, w = 36., 78., 7.; fl = 4; run = L / fl; land = 4.5; st = 46
    y = z = 0.
    for f in range(fl):
        dr = (run - land) / st; dz = R / fl / st
        for i in range(st):
            y0 = y + i * dr; zz = z + (i + 1) * dz; k.face([V((-w, y0, zz)), V((w, y0, zz)), V((w, y0 + dr, zz)), V((-w, y0 + dr, zz))], "paving"); k.face([V((-w, y0, zz - dz)), V((w, y0, zz - dz)), V((w, y0, zz)), V((-w, y0, zz))], "stone")
        for s in (-1, 1):
            a, b = V((s * (w + .3), y - .3, z + .2)), V((s * (w + .3), y + run - land, z + R / fl + .2)); k.beam(a - V((0, 0, 1.3)), b - V((0, 0, 1.3)), .8, 3.4, "stone"); rail(k, a, b, True, 1.05, 3.2)
        y += run - land; z += R / fl; k.box((0, y + land / 2, z - 1.), (2 * w + 1.4, land + .02, 2.), "paving")
        for s in (-1, 1): rail(k, (s * (w + .3), y, z), (s * (w + .3), y + land, z)); planter(k, (s * (w - 1.6), y + land / 2, z), 1.)
        y += land
    return k


def rail_m():
    k = Kit("elven_rail"); rail(k, (-1.5, 0, 0), (1.5, 0, 0)); return k


def ring():
    """tree-house gallery around a trunk, radius 4.6, floor at z = 0"""
    k = Kit("elven_ring"); n = 14; k.lathe((0, 0, 0), [(1.2, -1.9), (3.4, -.7), (4.7, -.35), (4.7, 0), (1.2, 0)], "wood", 28); k.lathe((0, 0, 0), [(4.74, -.2), (4.74, -.12)], "gold", 28)
    for i in range(n): a, b = i * TAU / n, (i + 1) * TAU / n; rail(k, P3(4.5, a, 0), P3(4.5, b, 0), False); i % 2 or finial(k, P3(4.5, a, 1.05), .5); ribbon(k, [P3(1.1, a, -3.4), P3(2.6, a, -2.0), P3(4.4, a, -.4)], .16, "wood", .2, 6)
    for i in range(4): lamp(k, P3(4.2, i * TAU / 4 + .4, -.5), .7)
    return k


def lamp_post():
    k = Kit("elven_lamp"); k.lathe((0, 0, 0), [(.32, 0), (.32, .3), (.14, .5), (.09, 2.8), (.14, 2.9)], "stone", 8); ribbon(k, [(0, 0, 2.8), (0, -.1, 3.7), (0, -.7, 4.1), (0, -1.0, 3.75)], .08, "gold", .08, 10); lamp(k, (0, -1., 3.8), .75); banner(k, (0, .38, 3.5), .55, 1.9); k.beam((0, 0, 3.53), (0, .4, 3.53), .05, .05, "gold"); return k


def plaza():
    """36 m paved circle with the gilded tree, planters and rim steps"""
    k = Kit("elven_plaza"); k.lathe((0, 0, 0), [(19.4, -2.2), (19.4, -.17), (18.7, -.17), (18.7, 0), (0, 0)], "paving", 72); inlay(k, 11.)
    for i in range(8): a = i * TAU / 8 + TAU / 16; planter(k, P3(15.6, a, 0), 1.7)
    return k


def giant(k, x, y, r, h, sd, lean=(0, 0)):
    """giant trunk with gripping roots; returns the crown point"""
    top = V((x + lean[0], y + lean[1], h)); tube(k, [(x, y, -1.5), (x, y, h * .3), (x + lean[0] * .4, y + lean[1] * .4, h * .65), top], lambda t: r * (1.75 * (1 - min(1, t * 3.2)) ** 2 + 1 - .25 * t), "bark", 26, 22, .13, sd, twist=1.1)
    rd = random.Random(sd)
    for i in range(8): a = i * TAU / 8 + rd.uniform(-.25, .25); L = r * rd.uniform(2.3, 3.6); tube(k, [P3(r * .7, a, r * 1.9) + V((x, y, 0)), P3(r * 1.35, a + .12, r * .75) + V((x, y, 0)), P3(L * .72, a + .3, r * .22) + V((x, y, 0)), P3(L, a + .5, -.45) + V((x, y, 0))], lambda t: r * (.42 - .30 * t), "bark", 9, 12, .12, sd + i)
    return top


def throne():
    """open hall under the World Tree's roots: 46 x 50 m, entrance at -Y, throne at +Y"""
    k = Kit("elven_throne"); k.box((0, 0, -1.6), (46, 50, 3.2), "paving")
    # floor inlay runs down the nave
    for s in (-1, 1):
        for o, w in ((0, .22), (1.0, .12)): flat(k, bez([(s * (2.2 + o), -24, 0), (s * (6.6 + o), -15, 0), (s * (3.4 + o), -5, 0), (s * (1.2 + o), 3, 0)], 40), w, .012)
        for j in range(6): y = -21 + j * 4.2; flat(k, bez([(0, y - 1.5, 0), (s * 1.6, y, 0), (s * 3.0, y + 1.8, 0), (s * 1.2, y + 3.0, 0), (0, y + 2.2, 0)], 14), .11, .014)
    flat(k, [V((0, -24, 0)), V((0, 3.5, 0))], .2, .013)
    n = 14
    for i in range(n): k.box((0, 5.2 + i * .42, i * .17 / 2 + .02), (19 - i * .12, .44, .17 * (i + 1)), "stone")
    k.box((0, 17.6, 1.2), (22, 13.4, 2.38), "paving"); Z = 2.4
    for s in (-1, 1): k.beam((s * 10.2, 4.7, .5), (s * 10.0, 11.3, 2.9), .9, 1.5, "stone"); planter(k, (s * 10.8, 4.3, 0), 1.2); planter(k, (s * 18.5, -20, 0), 2.0); planter(k, (s * 8.6, 12.6, Z), 1.0)
    tops = [giant(k, s * x, y, r, 19, 7 + i * 3 + (s > 0), (-s * 2.2, 0)) for i, (x, y, r) in enumerate(((13.8, -13, 2.0), (14.4, 4, 2.3))) for s in (-1, 1)]
    L1, R1, L2, R2 = tops
    for a, b, sg in ((L1, R1, 1), (L2, R2, 4)):  # overarching boughs
        m = (a + b) / 2 + V((0, 0, 5.5)); tube(k, [a - V((0, 0, 5)), a + V((1.8, 0, .5)), m, b + V((-1.8, 0, .5)), b - V((0, 0, 5))], lambda t: 1.25 - 1.3 * t * (1 - t), "bark", 14, 30, .13, sg); tube(k, [a - V((0, 0, 3)), a + V((2, .8, 2)), m + V((0, .5, 1.3)), b + V((-2, .4, 2.4)), b - V((0, 0, 2))], lambda t: .7, "bark", 9, 26, .1, sg + 2)
    for a, b, sg in ((L1, L2, 6), (R1, R2, 9)): tube(k, [a - V((0, 0, 4)), a + V((0, 2, 1)), (a + b) / 2 + V((0, 0, 3.4)), b + V((0, -2, 1)), b - V((0, 0, 4))], lambda t: .95 - .8 * t * (1 - t), "bark", 12, 22, .13, sg)
    # back wall of roots framing the window
    for i in range(15):
        u = (i - 7) / 7.; a = abs(u); s = 1 if u >= 0 else -1; bx = u * 13.5; r = .55 + .5 * ((i * 37) % 7) / 7
        if a < .1: continue
        tube(k, [(bx * 1.45 + s * 1.5, 15.5 - 4.5 * a, -.5 + Z * (a < .7)), (bx * .95, 20.3, 3.6), (s * (3.6 + 5.2 * a), 22.6, 9.5), (s * (3.7 + 7.5 * a), 23.4, 16), (s * (1.0 + 9 * a), 24.4, 25)], lambda t, r=r: r * (1.35 - .5 * t), "bark", 12, 24, .13, 20 + i, twist=.6)
    n = 20; vz = lambda t: 5.4 + 13 * t; vw = lambda t: 3.5 * math.sin(math.pi * t) ** .75
    for i in range(n): a, b = i / n, (i + 1) / n; q = [(-vw(a), a), (vw(a), a), (vw(b), b), (-vw(b), b)]; q = [q[j] for j in range(4) if not (i == 0 and j == 1 or i == n - 1 and j == 3)]; k.face([V((x, 22.6, vz(t))) for x, t in q], "stained", uvs=[(.5 + x / 7.2, t) for x, t in q])
    for s in (-1, 1): ribbon(k, [(s * vw(t / 12), 22.45, vz(t / 12)) for t in range(13)], .22, "gold", .3, 36); tracery(k, (s * 9.6, 22.8, 4.5), 3.6, 11, 0, True); tracery(k, (s * 14.6, 20.6, 3.5), 3.2, 9, -s * .3, True)
    for i in range(6):
        for s in (-1, 1): z0 = 6.4 + i * 1.7; ribbon(k, [(0, 22.4, z0), (s * .9, 22.4, z0 + .9), (s * min(2.9, vw((z0 + 2.4 - 5.4) / 13) * .9), 22.4, z0 + 2.4)], .07, "gold", .07, 8)
    ribbon(k, [(0, 22.4, 5.5), (0, 22.4, 18.3)], .13, "gold", .1, 6)
    # throne
    k.box((0, 19.4, Z + .25), (5, 3.6, .5), "stone"); k.box((0, 19.8, Z + 1.0), (1.7, 1.3, 1.0), "stone"); k.box((0, 19.55, Z + 1.55), (1.5, 1.1, .14), "banner")
    for s in (-1, 1): k.box((s * .95, 19.7, Z + 1.35), (.22, 1.3, 1.5), "gold"); ribbon(k, [(s * .95, 20.4, Z + .5), (s * 1.25, 20.5, Z + 3.0), (s * .9, 20.6, Z + 4.6), (0, 20.6, Z + 6.0)], .2, "gold", .16, 14); ribbon(k, [(s * .5, 20.4, Z + 1.5), (s * .75, 20.5, Z + 3.0), (0, 20.55, Z + 5.0)], .12, "gold", .1, 10)
    k.box((0, 20.45, Z + 2.7), (1.6, .16, 2.6), "banner")
    # side galleries
    for s in (-1, 1):
        for i in range(5):
            y = -22 + i * 9.; k.lathe((s * 21., y, 0), [(.7, 0), (.7, .5), (.4, .8), (.34, 6.0), (.9, 7.6), (.9, 7.8)], "wood", 10); k.lathe((s * 21, y, 7.8), [(.35, 0), (.28, 5.6), (.7, 6.8)], "wood", 10); finial(k, (s * 21, y, 7.7), .1)
            if i < 4: ogive(k, (s * 21, y, 5.0), (s * 21, y + 9, 5.0), 2.6, .42, "wood", .6, trim="gold"); ogive(k, (s * 21, y, 12.6), (s * 21, y + 9, 12.6), 5.2, .36, "wood", .5, trim="gold")
            if i in (1, 3): lamp(k, (s * 17.6, y + 1, 7.6), 1.1)
        k.box((s * 20.4, -4, 7.95), (4.2, 38, .36), "wood"); rail(k, (s * 18.4, -22.8, 8.1), (s * 18.4, 14.8, 8.1), False); rail(k, (s * 22.6, -24.6, 0), (s * 22.6, 14, 0)); k.beam((s * 18.3, -23, 7.85), (s * 18.3, 15, 7.85), .12, .16, "gold")
        for y in (-13, 4): banner(k, (s * 10.9, y - 2.4, 14.5), 1.7, 7.0); lamp(k, (s * 7.2, y, 19.3), 1.7)
    return k


def world_tree():
    """160 m: trunk of fused roots, twelve limbs, roots draped down the hill"""
    k = Kit("world_tree"); rd = random.Random(3); H = 92.
    tube(k, [(0, 0, -14), (0, 0, 14), (3, 1, 44), (-1, 2, 74), (0, 0, H)], lambda t: 17 + 23 * max(0, 1 - t * 2.6) ** 1.7 + 5 * max(0, t - .75) * 4, "bark", 64, 40, .15, 1., twist=1.3, uvs=.22)
    for i in range(22): a = i * TAU / 22 + rd.uniform(-.1, .1); r = rd.uniform(2.6, 5.2); tube(k, [P3(33, a - .1, -10), P3(25, a, 10), P3(17.5, a + .22, 36), P3(17, a + .5, 64), P3(19, a + .7, H + 4)], lambda t, r=r: r * (1.15 - .45 * t), "bark", 10, 26, .12, i * 1.7, uvs=.3)
    tips = []
    for i in range(13):
        a = i * TAU / 13 + rd.uniform(-.15, .15); L = rd.uniform(74, 112); z = H - 8 + rd.uniform(-10, 10); up = rd.uniform(16, 46); q = [P3(8, a, z - 14), P3(L * .28, a + .06, z + up * .38), P3(L * .62, a + rd.uniform(-.2, .2), z + up * .62), P3(L, a + rd.uniform(-.3, .3), z + up)]
        Q = tube(k, q, lambda t: 8.6 * (1 - t) ** .8 + 1.0, "bark", 12, 20, .14, i * 2.3, uvs=.25); tips += Q[8:]
        for j in range(4): t = rd.uniform(.35, .92); o = Q[int(t * 20)]; b = a + rd.choice((-1, 1)) * rd.uniform(.5, 1.1); l = rd.uniform(22, 46) * (1.2 - .4 * t); e = [o, o + P3(l * .5, b, rd.uniform(3, 12)), o + P3(l, b + rd.uniform(-.3, .3), rd.uniform(4, 24))]; S = tube(k, e, lambda u, t=t: (3.4 - 2.2 * t) * (1 - .8 * u), "bark", 7, 9, .1, j, uvs=.3); tips += S[4:]
    for i in range(17):  # draped roots, sparing the palace front (-Y)
        a = -math.pi / 2 + .42 + (TAU - .84) * i / 16; L = rd.uniform(66, 104); r = rd.uniform(3., 5.6); dz = lambda x: -58 * (max(0, x - 24) / 105) ** .8
        q = [P3(26, a, 12)] + [P3(x, a + (x - 26) * rd.uniform(-.0035, .0035), dz(x) + 1.5 + rd.uniform(-1.5, 3)) for x in (42, 58, 74)] + [P3(L, a + rd.uniform(-.15, .15), dz(L) - 5)]; tube(k, q, lambda t, r=r: r * (1.2 - .85 * t), "bark", 10, 26, .14, i * 3.1, uvs=.3)
        for s in (-1, 1): o = V(q[2]); tube(k, [o, P3(76, a + s * .10, dz(76) + 1), P3(96, a + s * .2, dz(96) - 5)], lambda t, r=r: r * .5 * (1 - .7 * t), "bark", 7, 12, .12, i + s, uvs=.35)
    import json, os; from kit import OUT
    json.dump([[round(p.x, 1), round(p.z, 1), round(-p.y, 1)] for p in tips], open(os.path.join(OUT, "world_tree_tips.json"), "w")); return k


for f in (hall, cathedral, belfry, bridge, stair, rail_m, ring, lamp_post, plaza, throne, world_tree): f().save()
