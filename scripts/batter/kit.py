"""The batter's kit, modelled for the body that wears it: pads with cane ribs, a knee roll and straps, a
helmet with its peak and steel grille, a forearm guard, a willow bat. (The gloves are in gloves.py: a
hand has to be closed on the handle first.) All Aline's own: no maker's shape, mark or picture. Metres, the
body standing at rest: left is +x, up +y, the way it faces +z."""
import numpy as np

WHITE, INK, STEEL, NAVY = (0.90, 0.89, 0.86), (0.055, 0.06, 0.07), (0.62, 0.63, 0.65), (0.035, 0.05, 0.095)
RUBBER, STRAP = (0.05, 0.05, 0.055), (0.80, 0.79, 0.76)

unit = lambda a: a / np.linalg.norm(a, axis=-1, keepdims=True)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
roll = lambda f: np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1))  # the round of one rib, 0..1..0 across it


class Piece:
    """Part of the kit: points, how they join, their colour and shine, and the bone they go with."""

    def __init__(self, points, normals, tris, colour, rough, metal, bone, also=None):
        n = len(points)
        self.p, self.n, self.t = np.asarray(points, float), unit(np.asarray(normals, float)), np.asarray(tris, int)
        self.c = np.broadcast_to(np.asarray(colour, float), (n, 3)).copy()
        self.r = np.broadcast_to(np.asarray(rough, float), (n,)).copy()
        self.m = np.broadcast_to(np.asarray(metal, float), (n,)).copy()
        self.bone = bone
        # A second bone and how far each point goes with it instead: a cuff bends where the wrist does.
        self.two, self.mix = also if also else (np.full(n, bone), np.zeros(n))


def sheet(at, us, vs, close_u=False):
    """A surface at(u, v) -> points over a grid, its normals from the surface itself and not the grid's
    flats, so a rib is round however few points cross it."""
    U, V = np.meshgrid(us, vs, indexing="ij")
    p = at(U, V)
    e = 1e-3
    lo, hi = us[0], us[-1]
    ends = (-9e9, 9e9) if close_u else (lo, hi)
    d = lambda f, a, b: f(np.clip(a + e, *ends), b) - f(np.clip(a - e, *ends), b)
    du = d(at, U, np.clip(V, vs[0] + 4 * e * (vs[-1] - vs[0]), vs[-1] - 4 * e * (vs[-1] - vs[0])))
    dv = at(U, np.clip(V + e, vs[0], vs[-1])) - at(U, np.clip(V - e, vs[0], vs[-1]))
    n = np.cross(du, dv)
    size = np.linalg.norm(n, axis=-1, keepdims=True)
    n = np.where(size > 1e-12, n / np.maximum(size, 1e-12), 0)
    nu, nv = len(us), len(vs)
    tris = []
    for i in range(nu if close_u else nu - 1):
        for k in range(nv - 1):
            a, b = i * nv + k, ((i + 1) % nu) * nv + k
            tris += [[a, b, a + 1], [b, b + 1, a + 1]]
    return p.reshape(-1, 3), n.reshape(-1, 3), np.array(tris)


def facing(p, n, tris, out):
    """Turns a surface so that it faces the way `out` says at each point."""
    if (np.einsum("ij,ij->i", n, out)).mean() < 0:
        n, tris = -n, tris[:, ::-1]
    return p, n, tris


def tube(path, radius, sides=8, closed=False, ends=True):
    """A round bar along a path."""
    path = np.asarray(path, float)
    n = len(path)
    ahead = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
    ahead = unit(ahead)
    up = np.array([0.0, 1, 0]) if abs(ahead[0][1]) < 0.9 else np.array([1.0, 0, 0])
    side = unit(np.cross(ahead[0], up))
    pts, nor = [], []
    r = np.broadcast_to(radius, (n,))
    for i in range(n):
        side = unit(side - ahead[i] * np.dot(side, ahead[i]))
        other = np.cross(ahead[i], side)
        for k in range(sides):
            a = 2 * np.pi * k / sides
            d = side * np.cos(a) + other * np.sin(a)
            pts.append(path[i] + d * r[i])
            nor.append(d)
    tris = []
    for i in range(n if closed else n - 1):
        for k in range(sides):
            a, b, c, d = i * sides + k, i * sides + (k + 1) % sides, ((i + 1) % n) * sides + k, ((i + 1) % n) * sides + (k + 1) % sides
            tris += [[a, b, c], [b, d, c]]
    if ends and not closed:
        for i, s in ((0, -1), (n - 1, 1)):
            c = len(pts)
            pts.append(path[i] + ahead[i] * r[i] * 0.6 * s)
            nor.append(ahead[i] * s)
            for k in range(sides):
                a, b = i * sides + k, i * sides + (k + 1) % sides
                tris.append([c, b, a] if s < 0 else [c, a, b])
    return np.array(pts), np.array(nor), np.array(tris)


# Aline's own mark (src/components/brand/logo-geometry.ts), without its letters.
MARK = [
    [(432, 122), (518, 122), (517, 368), (433, 368)], [(637, 122), (714, 122), (781, 368), (704, 368)], [(518, 336), (744, 168), (777, 198), (553, 386), (518, 370)],
    [(92, 736), (404, 461), (441, 503), (206, 736)], [(432, 476), (518, 476), (518, 730), (432, 730)], [(556, 493), (720, 493), (720, 509), (556, 509)], [(758, 476), (814, 476), (890, 730), (796, 730)],
]


def mark(on, out, colour, bone, cut=3):
    """The mark laid on a surface: `on(x, y)` for x and y of a mark one unit tall round its middle."""
    pts, tris = [], []
    for poly in MARK:
        q = (np.array(poly, float) - [491, 429]) / 614 * [1, -1]
        for k in range(1, len(q) - 1):
            a, b, c = q[0], q[k], q[k + 1]
            base = len(pts)
            rows = []
            for i in range(cut + 1):
                rows.append(len(pts))
                pts += [a + (b - a) * i / cut + (c - b) * j / cut for j in range(i + 1)]
            for i in range(cut):
                for j in range(i + 1):
                    x = rows[i] + j
                    y = rows[i + 1] + j
                    tris.append([x, y, y + 1])
                    if j < i:
                        tris.append([x, y + 1, x + 1])
            assert base >= 0
    pts, tris = np.array(pts), np.array(tris)
    p = on(pts[:, 0], pts[:, 1])
    n = out(p)
    q = p[tris]
    turn = np.einsum("ij,ij->i", np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), n[tris[:, 0]]) < 0
    tris[turn] = tris[turn][:, ::-1]
    return Piece(p, n, tris, colour, 0.5, 0, bone)


# ---------- The pads ----------

def leg_frame(joints, s):
    kn, an = joints[f"shin1.{s}"], joints[f"foot.{s}"]
    up = unit(kn - an)
    ahead = joints[f"toeTip.{s}"] - joints[f"heel.{s}"]
    front = unit(ahead - up * np.dot(ahead, up))
    out = np.cross(up, front) * (1 if s == "L" else -1)
    if (out[0] > 0) != (s == "L"):
        out = -out
    return kn, up, front, out, float(np.linalg.norm(kn - an))


class PadShape:
    """One pad, laid on its leg. `y` runs up the shin from the knee, `f` round the leg from its front."""

    def __init__(self, joints, s, cloth, girth):
        self.kn, self.up, self.front, self.out, self.shin = leg_frame(joints, s)
        self.s, self.g = s, girth
        self.top, self.foot = 0.36 * self.shin, -1.02 * self.shin
        self.knee_top, self.knee_low = 0.155 * self.shin, -0.095 * self.shin
        self.cloth = cloth

    def round(self, y):
        """Half the leg's width and depth inside the pad at height y (metres from the knee)."""
        t = y / self.shin
        ks = [-1.05, -0.8, -0.45, -0.15, 0.0, 0.15, 0.4]
        return np.interp(t, ks, [0.056, 0.058, 0.069, 0.069, 0.070, 0.073, 0.081]) * self.g, np.interp(t, ks, [0.058, 0.060, 0.070, 0.073, 0.077, 0.078, 0.083]) * self.g

    def reach(self, y, side):
        """How far round the leg the pad goes at height y: further on the outside, rounded at the top."""
        full = np.where(side > 0, np.interp(y / self.shin, [-1.0, -0.6, 0.0, 0.36], [76, 86, 82, 58]), np.interp(y / self.shin, [-1.0, -0.6, 0.0, 0.36], [68, 74, 70, 52]))
        end = np.clip(1 - (self.top - y) / (0.12 * self.shin), 0, 1)
        low = np.clip(1 - (y - self.foot) / (0.09 * self.shin), 0, 1)
        return np.radians(full) * (1 - 0.42 * end ** 2.4) * (1 - 0.22 * low ** 2.2)

    def place(self, y, f, r):
        a, b = self.round(y)
        ahead = 0.010 * smooth(0.02, 0.36, y / self.shin) * self.g
        flat = 0.004 * self.g
        return self.kn + self.up * y[..., None] + self.out * ((a + r) * np.sin(f))[..., None] + self.front * ((b + r) * np.cos(f) + ahead - flat * np.cos(f) ** 4)[..., None]

    def ribs(self, y, u):
        """How high the face stands, 0..1, from its ribs; and which kind of place it is."""
        t = y / self.shin
        inside = smooth(0.70, 0.62, np.abs(u))
        cane = roll(((u / 0.66 + 1) / 2 * 7) % 1) * inside
        k1, k2 = self.knee_low / self.shin, self.knee_top / self.shin
        shin = smooth(-1.0, -0.955, t) * smooth(k1 - 0.012, k1 - 0.045, t)
        thigh = smooth(k2 + 0.012, k2 + 0.04, t) * smooth(self.top / self.shin - 0.012, self.top / self.shin - 0.05, t)
        knee = roll(np.clip((t - k1) / (k2 - k1), 0, 1) * 3 % 1) * smooth(0.84, 0.74, np.abs(u)) * ((t > k1) & (t < k2))
        return cane * (shin + thigh), knee

    def outer(self, Y, U):
        side = np.sign(U)
        f = U * self.reach(Y, side)
        cane, knee = self.ribs(Y, U)
        # Thick in front, thin at the edge, and round where the two faces meet.
        e = np.sqrt(np.clip(1 - np.abs(U) ** 7, 0, 1)) * np.sqrt(np.clip(1 - np.clip(1 - (self.top - Y) / (0.035 * self.shin), 0, 1) ** 2, 0, 1)) * np.sqrt(np.clip(1 - np.clip(1 - (Y - self.foot) / (0.03 * self.shin), 0, 1) ** 2, 0, 1))
        body = 0.017 + 0.007 * smooth(1.0, 0.3, np.abs(U))
        return self.place(Y, f, 0.006 * self.g + (body + 0.0062 * cane + 0.0150 * knee) * e * self.g)

    def inner(self, Y, U):
        return self.place(Y, U * self.reach(Y, np.sign(U)), np.full_like(Y, 0.005 * self.g))


def pad(joints, s, cloth, girth, fine):
    shape = PadShape(joints, s, cloth, girth)
    k1, k2 = shape.knee_low, shape.knee_top
    f = fine
    ys = np.unique(np.concatenate([np.linspace(shape.foot, shape.foot + 0.05 * shape.shin, 5 * f), np.linspace(shape.foot + 0.05 * shape.shin, k1 - 0.045 * shape.shin, 6 * f), np.linspace(k1 - 0.045 * shape.shin, k2 + 0.045 * shape.shin, 21 * f + 1), np.linspace(k2 + 0.045 * shape.shin, shape.top, 9 * f)]))
    edge = np.linspace(-0.66, 0.66, 7 * 5 * f + 1)
    us = np.unique(np.concatenate([[-1, -0.985, -0.95, -0.88, -0.78, -0.7], edge, [0.7, 0.78, 0.88, 0.95, 0.985, 1]]))
    bone = f"shin1.{s}"
    pieces = []
    p, n, t = sheet(shape.outer, ys, us)
    U, Y = np.meshgrid(us, ys)
    mid = shape.kn + shape.up * Y.reshape(-1, 1)
    p, n, t = facing(p, n, t, p - mid)
    cane, knee = shape.ribs(Y, U)
    ribbed = np.maximum(cane, knee).reshape(-1)
    on = (np.abs(U) < 0.66).reshape(-1)
    dark = np.where(on, 0.66 + 0.34 * ribbed ** 0.6, 1.0)
    # A dark band where the knee roll meets the ribs, and piping round the edge.
    band = (np.abs(Y - k1) < 0.012 * shape.shin) | (np.abs(Y - k2) < 0.012 * shape.shin)
    colour = np.where((band & (np.abs(U) < 0.86)).reshape(-1, 1), np.array(INK) * 2.2, np.array(WHITE) * dark[:, None])
    pieces.append(Piece(p, n, t, colour, 0.52, 0, bone))
    p, n, t = sheet(shape.inner, ys[:: 4 * f], us[:: 4 * f])
    mid = shape.kn + shape.up * np.repeat(ys[:: 4 * f], len(us[:: 4 * f]))[:, None]
    p, n, t = facing(p, n, t, mid - p)
    pieces.append(Piece(p, n, t, np.array(WHITE) * 0.45, 0.9, 0, bone))
    ring_y = np.concatenate([np.linspace(shape.foot, shape.top, 26 * f), np.full(10 * f, shape.top), np.linspace(shape.top, shape.foot, 26 * f), np.full(10 * f, shape.foot)])
    ring_u = np.concatenate([np.full(26 * f, 1.0), np.linspace(1, -1, 10 * f), np.full(26 * f, -1.0), np.linspace(-1, 1, 10 * f)])
    apart = np.concatenate([[True], (np.abs(np.diff(ring_y)) + np.abs(np.diff(ring_u))) > 1e-9])
    ring_y, ring_u = ring_y[apart][:-1], ring_u[apart][:-1]
    path = shape.place(ring_y, ring_u * shape.reach(ring_y, np.where(ring_u >= 0, 1.0, -1.0)), np.full_like(ring_y, 0.0075 * girth))
    p, n, t = tube(path, 0.0042 * girth, 6, closed=True)
    pieces.append(Piece(p, n, t, np.array(INK) * 1.6, 0.6, 0, bone))
    # Three straps round the back of the leg, on the cloth.
    for y in (-0.16, -0.48, -0.83):
        pieces.append(strap(shape, y * shape.shin, cloth, bone, f))
    return pieces, shape


def strap(shape, y, cloth, bone, f):
    rel = cloth - shape.kn
    h = rel @ shape.up
    near = rel[np.abs(h - y) < 0.045 * shape.shin / 0.45]
    a, b = near @ shape.out, near @ shape.front
    ang = np.arctan2(a, b)
    r = np.hypot(a, b)
    keep = r < 0.13 * shape.g
    lo, hi = shape.reach(np.array(y), 1.0) - 0.06, 2 * np.pi - shape.reach(np.array(y), -1.0) + 0.06
    fs = np.linspace(lo, hi, 14 * f)

    def far(t):
        d = np.abs((ang[keep][None] - np.ravel(t)[:, None] + np.pi) % (2 * np.pi) - np.pi)
        w = np.where(d < 0.42, r[keep][None], 0)
        return np.maximum(w.max(axis=1), 0.055 * shape.g).reshape(np.shape(t))

    rs = far(fs)
    k = np.ones(5) / 5
    rs = np.maximum(np.convolve(np.pad(rs, 2, mode="edge"), k, "valid"), rs - 0.002)
    ra, rb = shape.round(np.array(y))
    ends = lambda t: np.interp(t, fs, rs)
    edge = lambda t: 1 / np.sqrt((np.sin(t) / (ra + 0.010 * shape.g)) ** 2 + (np.cos(t) / (rb + 0.010 * shape.g)) ** 2)
    blend = lambda t: np.minimum(smooth(lo, lo + 0.35, t), smooth(hi, hi - 0.35, t))

    def at(t, w):
        q = ends(t) * blend(t) + edge(t) * (1 - blend(t)) + 0.0035 * np.sqrt(np.clip(1 - np.abs(w) ** 6, 0, 1))
        return shape.kn + shape.up * (y + w * 0.017 * shape.g)[..., None] + shape.out * (q * np.sin(t))[..., None] + shape.front * (q * np.cos(t))[..., None]

    p, n, t = sheet(at, fs, np.array([-1, -0.9, -0.4, 0.4, 0.9, 1.0]))
    p, n, t = facing(p, n, t, p - (shape.kn + shape.up * y))
    return Piece(p, n, t, STRAP, 0.8, 0, bone)


def tuck(points, shape, joints):
    """The trouser leg inside its pad: cloth that would stand through the pad's back is laid under it."""
    rel = points - shape.kn
    y, a, b = rel @ shape.up, rel @ shape.out, rel @ shape.front
    near = (y < shape.top) & (y > shape.foot - 0.03) & (np.hypot(a, b) < 0.16 * shape.g)
    f = np.arctan2(a, b)
    ra, rb = shape.round(y)
    limit = 1 / np.sqrt((np.sin(f) / (ra - 0.001)) ** 2 + (np.cos(f) / (rb - 0.001)) ** 2)
    lim = np.where(f > 0, shape.reach(y, 1.0), shape.reach(y, -1.0))
    under = smooth(lim + 0.25, lim - 0.05, np.abs(f)) * near
    r = np.hypot(a, b)
    k = np.where(r > limit, limit / np.maximum(r, 1e-9), 1)
    k = 1 + (k - 1) * under
    out = points.copy()
    out += (shape.out * (a * (k - 1))[:, None] + shape.front * (b * (k - 1))[:, None])
    return out


# ---------- The helmet ----------

class HelmetShape:
    """The shell round a head: `a` runs round it from the front, `h` from the rim (0) to the crown (1)."""

    def __init__(self, skin, joints):
        head = skin[np.linalg.norm(skin - joints["head"], axis=1) < 0.17 * 1.0]
        eye = (joints["eye.L"] + joints["eye.R"]) / 2
        above = head[head[:, 1] > eye[1]]
        self.eye = eye
        self.w = float(np.abs(above[:, 0]).max())
        back, front = above[:, 2].min(), above[(above[:, 1] > eye[1] + 0.035)][:, 2].max()
        self.crown = float(head[:, 1].max())
        self.k = self.w / 0.078  # the head's size against a grown one's
        self.mid = np.array([0, eye[1] + 0.030 * self.k, (back + front) / 2 - 0.002])
        self.d = float((front - back) / 2)
        self.nose = joints["nose"]

    def rim(self, a):
        """How far down the shell comes: above the brows in front, over the ears and down to the nape."""
        d = np.abs(np.degrees((a + np.pi) % (2 * np.pi) - np.pi))
        return np.interp(d, [0, 40, 58, 72, 84, 100, 118, 135, 160, 180], [0.010, 0.006, -0.010, -0.052, -0.088, -0.098, -0.088, -0.066, -0.056, -0.055]) * self.k

    def at(self, a, h, off=0.0):
        k = self.k
        a = np.asarray(a, float)
        h = np.asarray(h, float)
        tall = self.crown + 0.026 * k - self.mid[1]
        rim = self.rim(a)
        # Up the shell by angle: from the rim to the crown, square to it at the top.
        top = np.pi / 2
        low = np.arcsin(np.clip(rim / tall, -0.95, 0.95))
        q = low + (top - low) * h
        y = np.where(q >= 0, tall * np.sin(q), tall * np.sin(q) * 0.98)
        flat = np.where(q >= 0, np.clip(np.cos(q), 0, 1) ** 0.86, np.cos(np.minimum(q, 0) * 0.30))
        wide, deep = self.w + 0.024 * k + off, self.d + 0.029 * k + off
        c, s = np.cos(a), np.sin(a)
        z = c * deep
        x = s * wide
        # Behind the ear the shell tucks in toward the neck.
        tuckin = np.where(y < 0, 1 - 0.62 * (y / tall) ** 2, 1)
        return self.mid + np.stack([x * flat * tuckin, y + off * np.sin(np.maximum(q, 0)), z * flat * (1 + (tuckin - 1) * smooth(0.25, -0.25, c))], -1)


def helmet(skin, joints, fine):
    s = HelmetShape(skin, joints)
    k = s.k
    f = fine
    A = np.linspace(-np.pi, np.pi, 72 * f, endpoint=False)
    H = np.concatenate([np.linspace(0, 0.12, 4 * f), np.linspace(0.12, 1, 22 * f)[1:]])
    pieces = []
    p, n, t = sheet(s.at, A, H, close_u=True)
    p, n, t = facing(p, n, t, p - s.mid)
    pieces.append(Piece(p, n, t, NAVY, 0.42, 0, "head"))
    pieces.append(mark(lambda x, y: s.at(x * 0.034 * k / (s.w + 0.02), 0.365 + y * 0.034 * k / 0.155, 0.0016 * k), lambda q: unit(q - s.mid), WHITE, "head"))
    p, n, t = sheet(lambda a, h: s.at(a, h, -0.009 * k), A[:: 2 * f], H[:: 2 * f], close_u=True)
    p, n, t = facing(p, n, t, s.mid - p)
    pieces.append(Piece(p, n, t, (0.02, 0.02, 0.022), 0.95, 0, "head"))
    rim = np.stack([s.at(a, np.array(0.0), -0.004 * k) for a in np.linspace(-np.pi, np.pi, 72 * f, endpoint=False)])
    p, n, t = tube(rim, 0.0062 * k, 7, closed=True)
    pieces.append(Piece(p, n, t, INK, 0.7, 0, "head"))

    # The peak: a curved plate out over the eyes.
    span = np.radians(64)

    def peak(a, v, side):
        root = s.at(a, np.full_like(a, 0.035), -0.002 * k)
        way = unit(np.stack([np.sin(a) * 0.42, np.full_like(a, 0.0), np.cos(a) * 0 + 1], -1))
        long = 0.062 * k * np.sqrt(np.clip(1 - (np.abs(a) / span) ** 2.6, 0, 1))
        drop = -0.20 * v - 0.10 * v ** 2
        thick = 0.0030 * k * np.sqrt(np.clip(1 - v ** 8, 0, 1)) * side
        return root + way * (long * v)[..., None] + np.array([0, 1.0, 0]) * (long * drop + thick)[..., None]

    a = np.linspace(-span, span, 30 * f)
    v = np.concatenate([np.linspace(0, 0.9, 5 * f), [0.96, 1.0]])
    for side in (1, -1):
        p, n, t = sheet(lambda q, w, side=side: peak(q, w, side), a, v)
        p, n, t = facing(p, n, t, np.tile([0.0, side, 0], (len(p), 1)))
        pieces.append(Piece(p, n, t, np.array(NAVY) * (1 if side > 0 else 0.7), 0.4, 0, "head"))

    # The grille: four bars round the face from ear flap to ear flap, bowed close to it, held by two uprights.
    eye, nose = s.eye, s.nose
    root = [s.at(np.radians(72.0), np.array(h), 0.0035 * k) for h in (0.10, 0.075, 0.05, 0.025)]
    bars = []
    for i, (y, out) in enumerate(((-0.022, 0.036), (-0.050, 0.039), (-0.078, 0.036), (-0.104, 0.027))):
        u = np.linspace(-1, 1, 30 * f)
        end = root[i] - [0, 0.004 * i * k, 0]
        wide = abs(end[0])
        g = np.abs(u) ** 1.5
        x = np.sign(u) * wide * np.sin(np.abs(u) * np.pi / 2) ** 0.80
        z = end[2] + (nose[2] + out * k - end[2]) * np.cos(np.abs(u) * np.pi / 2) ** 0.72
        h = eye[1] + y * k + (end[1] - eye[1] - y * k) * smooth(0.35, 1.0, g)
        bars.append(np.stack([x, h, z], -1))
        p, n, t = tube(bars[-1], 0.0031 * k, 7)
        pieces.append(Piece(p, n, t, STEEL, 0.28, 1.0, "head"))
    for side in (-1, 1):
        path = np.array([b[np.argmin(np.abs(b[:, 0] - side * 0.026 * k))] + [0, 0, -0.003 * k] for b in bars])
        path = np.concatenate([[path[0] + [0, 0.020 * k, -0.004 * k]], path])
        u = np.linspace(0, len(path) - 1, 9 * f)
        fine_path = np.stack([np.interp(u, range(len(path)), path[:, c]) for c in range(3)], -1)
        p, n, t = tube(fine_path, 0.0029 * k, 7)
        pieces.append(Piece(p, n, t, STEEL, 0.28, 1.0, "head"))
        # Where the bars are screwed to the ear flap.
        plate = np.stack([s.at(side * np.radians(76.0), np.array(h), 0.0045 * k) for h in np.linspace(0.02, 0.13, 6)])
        p, n, t = tube(plate, 0.0062 * k, 8)
        pieces.append(Piece(p, n, t, INK, 0.5, 0.2, "head"))
    # The strap: from each ear flap along the jaw to under the chin.
    chin = skin[(np.abs(skin[:, 0]) < 0.012 * k) & (skin[:, 1] > nose[1] - 0.11 * k) & (skin[:, 1] < nose[1] - 0.045 * k) & (skin[:, 2] > nose[2] - 0.075 * k)]
    low = chin[np.argmin(chin[:, 1] - 0.55 * chin[:, 2])]
    jaw = s.at(np.radians(80.0), np.array(0.0), -0.012 * k)
    u = np.linspace(-1, 1, 20 * f)
    far = np.abs(u) ** 1.15
    path = np.stack([np.sign(u) * abs(jaw[0]) * far * 0.97, low[1] - 0.004 + (jaw[1] - low[1]) * far, low[2] - 0.004 + (jaw[2] - low[2]) * far], -1)
    p, n, t = tube(path, 0.0038 * k, 6)
    pieces.append(Piece(p, n, t, INK, 0.85, 0, "head"))
    return pieces, s


# ---------- The forearm guard ----------

def guard(joints, s, skin, k, fine):
    """A moulded plate over the outside of the front forearm, wrist to elbow, with two bands."""
    el, wr = joints[f"fore1.{s}"], joints[f"hand.{s}"]
    along = unit(wr - el)
    long = np.linalg.norm(wr - el)
    thumb = joints[f"gripEnd.{s}"] - joints[f"grip.{s}"]
    palm = joints[f"grip.{s}"] - wr
    back = -unit(palm - along * np.dot(palm, along))
    little = unit(-(thumb - along * np.dot(thumb, along)))
    out = unit(back * 0.75 + little * 0.65)
    side = np.cross(along, out)
    rel = skin - el
    t = rel @ along
    near = (t > -0.02) & (t < long + 0.01) & (np.linalg.norm(rel - np.outer(t, along), axis=1) < 0.075)
    ang, r, h = np.arctan2(rel[near] @ side, rel[near] @ out), np.linalg.norm(rel[near] - np.outer(t[near], along), axis=1), t[near]

    def skin_r(y, a):
        yy, aa = np.ravel(y), np.ravel(a)
        d = ((h[None] - yy[:, None]) / 0.022) ** 2 + ((((ang[None] - aa[:, None]) + np.pi) % (2 * np.pi) - np.pi) / 0.5) ** 2
        w = np.exp(-d)
        return ((w * r[None]).sum(1) / np.maximum(w.sum(1), 1e-9)).reshape(np.shape(y))

    lo, hi = 0.20 * long, 0.86 * long
    f = fine
    ys = np.linspace(lo, hi, 16 * f)
    us = np.linspace(-1, 1, 15 * f)
    lift = lambda y, u: np.sqrt(np.clip(1 - np.abs(u) ** 5, 0, 1)) * np.sqrt(np.clip(1 - np.abs(2 * (y - lo) / (hi - lo) - 1) ** 7, 0, 1))

    def at(y, u):
        a = u * np.radians(74) * (1 - 0.22 * np.abs(2 * (y - lo) / (hi - lo) - 1) ** 3)
        ridge = 0.0045 * (smooth(0.34, 0.24, np.abs(u - 0.42)) + smooth(0.34, 0.24, np.abs(u + 0.42)) + smooth(0.16, 0.10, np.abs(u)))
        q = skin_r(y, a) + (0.003 + (0.009 + ridge) * lift(y, u)) * k
        return el + along * y[..., None] + (out * np.cos(a)[..., None] + side * np.sin(a)[..., None]) * q[..., None]

    p, n, t = sheet(at, ys, us)
    mid = el + along * np.repeat(ys, len(us))[:, None]
    p, n, t = facing(p, n, t, p - mid)
    pieces = [Piece(p, n, t, WHITE, 0.5, 0, f"fore2.{s}")]
    for y in (0.30, 0.74):
        yy = y * long
        a = np.linspace(np.radians(66), 2 * np.pi - np.radians(66), 14 * f)
        band = lambda q, w, yy=yy: el + along * (yy + w * 0.0125 * k)[..., None] + (out * np.cos(q)[..., None] + side * np.sin(q)[..., None]) * (skin_r(np.full_like(q, yy), q) + 0.0022 * k)[..., None]
        p, n, t = sheet(band, a, np.array([-1.0, 0.0, 1.0]))
        p, n, t = facing(p, n, t, p - (el + along * yy))
        pieces.append(Piece(p, n, t, INK, 0.85, 0, f"fore2.{s}"))
    return pieces


# ---------- The bat ----------

BLADE, HANDLE, WIDE = 0.565, 0.295, 0.108  # a full-size bat: 86 cm


def bat(fine):
    """A bat on its own axes: the handle point (where the two gloves meet) at 0, the toe down -y, the face +z."""
    f = fine
    top = 0.105  # the end of the handle, above the handle point
    neck = top - HANDLE
    toe = neck - BLADE

    def section(v):
        """Half the width, the face's bow, the edge's and the spine's depth at v (0 shoulder, 1 toe)."""
        wide = WIDE / 2 * np.clip(np.interp(v, [0, 0.012, 0.03, 0.06, 0.10, 0.15, 1], [0.34, 0.52, 0.74, 0.90, 0.975, 1, 1]), 0, 1)
        r = np.clip((v - 0.955) / 0.045, 0, 1)
        wide = wide * (1 - 0.34 * r ** 2.6)
        edge = np.interp(v, [0, 0.1, 0.35, 0.72, 0.9, 1], [0.022, 0.024, 0.031, 0.037, 0.030, 0.021])
        spine = np.interp(v, [0, 0.1, 0.35, 0.70, 0.9, 1], [0.026, 0.034, 0.050, 0.062, 0.042, 0.024])
        return wide, edge, spine

    vs = np.unique(np.concatenate([np.linspace(0, 0.15, 9 * f), np.linspace(0.15, 0.9, 12 * f), np.linspace(0.9, 1, 8 * f)]))
    us = np.linspace(0, 1, 44 * f, endpoint=False)

    def ring(u, v):
        wide, edge, spine = section(v)
        a = u * 2 * np.pi
        c, s = np.cos(a), np.sin(a)
        x = np.sign(c) * np.abs(c) ** 0.28
        q = np.abs(x)
        front = 0.0035 * (1 - q ** 2) + 0.010
        behind = -(edge - 0.010) - (spine - edge) * np.clip(1 - q, 0, 1) ** 1.25 * (1 - 0.35 * np.sin(np.pi * np.clip(1 - q, 0, 1)))
        z = np.where(s >= 0, front, behind)
        near = np.clip(np.abs(s) / 0.30, 0, 1)
        z = np.where(s >= 0, front * near ** 0.5, front * 0 + behind * near ** 0.5)
        return np.stack([x * wide, neck - BLADE * v, z], -1)

    p, n, t = sheet(ring, us, vs, close_u=True)
    mid = np.stack([np.zeros(len(p)), p[:, 1], np.full(len(p), -0.012)], -1)
    p, n, t = facing(p, n, t, p - mid)
    grain = np.random.default_rng(7)
    lines = np.sort(grain.uniform(-WIDE / 2, WIDE / 2, 15))
    dark = np.exp(-((p[:, 0][:, None] - lines[None]) / 0.0011) ** 2).max(axis=1)
    tone = 1 - 0.10 * dark + 0.03 * np.sin(p[:, 0] * 190 + 1.3) - 0.05 * smooth(0.90, 1.0, (neck - p[:, 1]) / BLADE)
    blade = Piece(p, n, t, np.array([0.80, 0.655, 0.455]) * tone[:, None], 0.50, 0, "bat")
    for v, up in ((0, 1), (1, -1)):
        r = ring(us, np.full_like(us, float(v)))
        base = len(blade.p)
        blade.p = np.concatenate([blade.p, r, r.mean(0, keepdims=True)])
        blade.n = np.concatenate([blade.n, np.tile([0.0, up, 0], (len(us) + 1, 1))])
        blade.c, blade.r, blade.m = np.concatenate([blade.c, np.tile(blade.c[:1], (len(us) + 1, 1))]), np.concatenate([blade.r, np.full(len(us) + 1, 0.6)]), np.concatenate([blade.m, np.zeros(len(us) + 1)])
        fan = [[base + len(us), base + i, base + (i + 1) % len(us)] for i in range(len(us))]
        cap = np.array(fan)
        a, b, c = blade.p[cap[0]]
        if np.dot(np.cross(b - a, c - a), [0, up, 0]) < 0:
            cap = cap[:, ::-1]
        blade.t = np.concatenate([blade.t, cap])
    blade.two, blade.mix = np.full(len(blade.p), "bat"), np.zeros(len(blade.p))

    # The handle in its rubber: ribbed, a little fatter at the end, thinner into the blade.
    hs = np.linspace(0, 1, 60 * f)
    rad = np.interp(hs, [0, 0.02, 0.06, 0.12, 0.9, 1], [0.0120, 0.0168, 0.0186, 0.0168, 0.0162, 0.0152])
    path = np.stack([np.zeros_like(hs), top - (HANDLE + 0.012) * hs, np.full_like(hs, -0.006)], -1)
    p, n, t = tube(path, rad, 14)
    tone = 0.75 + 0.5 * (np.repeat(np.sin(hs * 2 * np.pi * 26), 14) > 0)
    tone = np.concatenate([tone, np.ones(len(p) - len(tone))])
    grip = Piece(p, n, t, np.array(RUBBER)[None] * tone[:, None], 0.82, 0, "bat")
    badge = mark(lambda x, y: np.stack([x * 0.062, neck - 0.155 + y * 0.062, 0.0142 - 0.0035 * (x * 0.062 / (WIDE / 2)) ** 2], -1), lambda q: np.tile([0.0, 0, 1], (len(q), 1)), NAVY, "bat", 1)
    return [blade, grip, badge]
