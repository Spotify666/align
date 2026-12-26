"""Batting gloves on hands that hold a bat. The body's own hand is closed round the handle first, finger by
finger, each bone keeping its length; the glove is then built on it: leather over the hand, ribbed pads
down the back of every finger and the thumb, a padded back, an elastic cuff with its strap. Blender joins
the parts into one skin, as leather is. Metres, the body standing at rest."""
import bpy
import numpy as np

from kit import INK, WHITE, Piece, facing, roll, sheet, smooth, tube, unit
from people import HANDLE

FINGER = 0.0088  # half a finger's thickness


def frame(a, b):
    x = unit(a)
    y = unit(b - x * np.dot(b, x))
    return np.stack([x, y, np.cross(x, y)], 1)


def closed(body, v, joints, s, k):
    """The hand closed on the handle: its points, and each finger's four joints from knuckle to tip."""
    j = lambda n, e="head": body.joint(v, f"{n}.{s}____{e}") * 0.1
    lift = joints[f"hand.{s}"] - j("wrist")
    g, u = joints[f"grip.{s}"], unit(joints[f"gripEnd.{s}"] - joints[f"grip.{s}"])
    wrist = joints[f"hand.{s}"]
    reach = g - wrist
    index, little = j("finger2-1") + lift, j("finger5-1") + lift
    palm = unit(np.cross(unit((index + little) / 2 - wrist), unit(index - little)) * (1 if s == "L" else -1))
    ahead = unit(reach - palm * np.dot(reach, palm))
    ahead = unit(ahead - u * np.dot(ahead, u))
    into = unit(palm - u * np.dot(palm, u) - ahead * np.dot(palm, ahead))
    fingers, moves = {}, {}
    for f in range(1, 6):
        rest = [j(f"finger{f}-{n}") + lift for n in (1, 2, 3)] + [j(f"finger{f}-3", "tail") + lift]
        base = rest[0]
        c = g + u * np.dot(base - g, u)
        flat = lambda p: np.array([np.dot(p - c, ahead), np.dot(p - c, into)])
        way = 1.0
        around = (HANDLE + FINGER + 0.0025) * (0.97 if f in (2, 3) else 0.99)
        drift = 0.0
        if f == 1:
            # The thumb comes round the other way and lies over the first fingers, a little toward the blade.
            way, around, drift = -1.0, HANDLE + FINGER + 0.0065, 0.16
        at = flat(base)
        out, d = [base], None
        for n in range(3):
            long = np.linalg.norm(rest[n + 1] - rest[n])
            best = None
            for a in np.radians(np.arange(-100, 281, 1.0)):
                step = np.array([np.cos(a), np.sin(a)]) if way > 0 else np.array([-np.cos(a), np.sin(a)])
                end = at + step * long
                far = np.linalg.norm(end - 0)
                mid = np.linalg.norm(at + step * long / 2)
                turn = 0 if d is None else a - d
                if d is not None and not (0.0 <= turn <= np.radians(108)):
                    continue
                if d is None and not (np.radians(-12) <= a <= np.radians(95)):
                    continue
                cost = abs(far - around) + 2.0 * max(0, around - 0.0045 - mid) + 0.0006 * abs(turn)
                if best is None or cost < best[0]:
                    best = (cost, a, end)
            d, at = best[1], best[2]
            p = c + ahead * at[0] + into * at[1] + u * (drift * long * (n + 1))
            out.append(p)
        # Each bone at its own length.
        for n in range(3):
            long = np.linalg.norm(rest[n + 1] - rest[n])
            out[n + 1] = out[n] + unit(out[n + 1] - out[n]) * long
        fingers[f] = np.array(out)
        axis0 = unit(np.cross(rest[2] - rest[0], palm)) if f > 1 else unit(np.cross(rest[3] - rest[0], palm))
        for n in range(3):
            a0, a1 = rest[n + 1] - rest[n], out[n + 1] - out[n]
            curl = u if np.dot(np.cross(ahead * way, into), u) > 0 else -u
            hinge0 = axis0 if np.dot(np.cross(a0, axis0), palm) < 0 else -axis0
            R = frame(a1, curl) @ frame(a0, hinge0 if np.dot(np.cross(a0, hinge0), palm) * np.dot(np.cross(a1, curl), into) > 0 else -hinge0).T
            moves[f"finger{f}-{n + 1}"] = (R, rest[n], out[n])
    # The skin follows its bones; what belongs to none of them stays with the palm.
    names = body.names
    idx = [i for i, n in enumerate(names) if n.endswith(f".{s}") and (n.startswith(("wrist", "metacarpal", "finger", "lowerarm02")))]
    near = np.where(body.weights[:, idx].sum(axis=1) > 0.5)[0]
    near = near[near < 13380]
    p0 = v[near] * 0.1 + lift
    out = np.zeros_like(p0)
    total = np.zeros(len(near))
    for i in idx:
        w = body.weights[near, i]
        name = names[i].split(".")[0]
        if name in moves:
            R, a, b = moves[name]
            q = (p0 - a) @ R.T + b
        else:
            q = p0
        out += w[:, None] * q
        total += w
    out /= total[:, None]
    where = {int(n): i for i, n in enumerate(near)}
    faces = [[where[int(x)] for x in f] for f in body.faces if all(int(x) in where for x in f)]
    return out, faces, fingers, dict(g=g, u=u, ahead=ahead, into=into, palm=palm, wrist=wrist)


def along(path, d):
    """The place and direction at each distance along a finger's bones."""
    seg = np.linalg.norm(np.diff(path, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    d = np.clip(d, 0, s[-1])
    p = np.stack([np.interp(d, s, path[:, c]) for c in range(3)], -1)
    return p, s


def solid(name, p, t):
    m = bpy.data.meshes.new(name)
    m.from_pydata(p.tolist(), [], t.tolist() if hasattr(t, "tolist") else t)
    m.update()
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def pillow(at, out, nu, nv, thick):
    """A closed pad: a face at(a, b) raised by thick(a, b), and its flat back."""
    a, b = np.linspace(-1, 1, nu), np.linspace(-1, 1, nv)
    A, B = np.meshgrid(a, b, indexing="ij")
    base, up = at(A, B), out(A, B)
    top = base + up * thick(A, B)[..., None]
    low = base - up * 0.004
    P = np.concatenate([top.reshape(-1, 3), low.reshape(-1, 3)])
    n = nu * nv
    t = []
    for i in range(nu - 1):
        for k in range(nv - 1):
            q = i * nv + k
            t += [[q, q + nv, q + nv + 1, q + 1], [n + q, n + q + 1, n + q + nv + 1, n + q + nv]]
    edge = [i * nv for i in range(nu)] + [(nu - 1) * nv + k for k in range(1, nv)] + [i * nv + nv - 1 for i in range(nu - 2, -1, -1)] + [k for k in range(nv - 2, 0, -1)]
    for i in range(len(edge)):
        x, y = edge[i], edge[(i + 1) % len(edge)]
        t.append([x, y, n + y, n + x])
    return P, t


def hangs(p, h, s, k):
    """The fingers stay closed on the handle, the palm turns with the hand, the cuff goes with the forearm:
    which two of the three each point lies between, and how far toward the second."""
    q = p - h["wrist"]
    reach = h["g"] - h["wrist"]
    along = unit(reach - h["palm"] * np.dot(reach, h["palm"]))
    t = q @ along / np.dot(reach, along)
    fingers = smooth(0.50, 0.92, t)
    cuff = smooth(0.10, -0.32, t)
    near = t < 0.4
    names = np.where(near, f"fore2.{s}", f"fist.{s}")
    return f"hand.{s}", (names, np.where(near, cuff, fingers))


def glove(body, v, joints, s, k, triangles):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    hand, faces, fingers, h = closed(body, v, joints, s, k)
    g, u, ahead, into, palm, wrist = (h[x] for x in ("g", "u", "ahead", "into", "palm", "wrist"))
    elbow = joints[f"fore1.{s}"]
    arm = unit(elbow - wrist)
    parts = []
    # Leather over the hand itself.
    o = solid("hand", hand, faces)
    m = o.modifiers.new("fat", "DISPLACE")
    m.strength, m.mid_level = 0.0034 * k, 0.0
    parts.append(o)
    marks = []  # which part each place belongs to, for its colour
    pads = []

    def rib_pad(path, half, start, ribs, height, axis, tail=0.004):
        _, d = along(path, np.array(0.0))
        length = d[-1] - start + tail
        ext = np.concatenate([path, [path[-1] + unit(path[-1] - path[-2]) * 0.012]])

        def base(A, B):
            t = start + (A + 1) / 2 * length
            p, _ = along(ext, t)
            return p + axis * (B * half)[..., None]

        def out(A, B):
            t = start + (A + 1) / 2 * length
            a, _ = along(ext, t - 0.004)
            b, _ = along(ext, t + 0.004)
            way = b - a
            way = way / np.maximum(np.linalg.norm(way, axis=-1, keepdims=True), 1e-9)
            n = np.cross(np.broadcast_to(axis, way.shape), way)
            sign = np.sign((n * (p_out(t))).sum(-1, keepdims=True))
            return n * np.where(sign == 0, 1, sign)

        centre = g

        def p_out(t):
            p, _ = along(ext, t)
            q = p - centre
            return q - axis * (q @ axis)[..., None]

        def thick(A, B):
            r = roll((A + 1) / 2 * ribs % 1)
            e = np.sqrt(np.clip(1 - np.abs(B) ** 3.2, 0, 1)) * np.sqrt(np.clip(1 - np.abs(A) ** 14, 0, 1))
            return FINGER * k * (0.35 + 0.45 * e) + height * (0.42 + 0.58 * r ** 0.8) * e

        P, t = pillow(base, out, ribs * 8 + 1, 11, thick)
        return P, t

    for f, ribs in ((2, 5), (3, 5), (4, 5), (5, 4)):
        P, t = rib_pad(fingers[f], 0.0098 * k, 0.003, ribs, 0.0105 * k, u)
        parts.append(solid(f"finger{f}", P, t))
        pads.append(P)
    tb = fingers[1]
    side = unit(np.cross(tb[3] - tb[1], (tb[1] + tb[3]) / 2 - g))
    P, t = rib_pad(tb[1:], 0.0112 * k, -0.004, 3, 0.0115 * k, side)
    parts.append(solid("thumb", P, t))
    pads.append(P)
    # The padded back of the hand, four ribs from the knuckles to the wrist.
    kn = (fingers[2][0] + fingers[5][0]) / 2
    width = np.linalg.norm(fingers[2][0] - fingers[5][0]) / 2 + 0.0125 * k
    line = unit(fingers[2][0] - fingers[5][0])
    down = wrist + arm * 0.004 - kn
    skin = hand

    def back_at(A, B):
        t = (A + 1) / 2
        w = width * (1 - 0.22 * t)
        p = kn - unit(down) * 0.006 + down[None, None] * t[..., None] + line * (B * w)[..., None]
        flat = p.reshape(-1, 3)
        dist = np.stack([((skin - q) @ -palm)[np.linalg.norm((skin - q) - np.outer((skin - q) @ palm, palm), axis=1) < 0.010].max(initial=0.010) for q in flat])
        return (flat - palm * dist[:, None]).reshape(p.shape)

    P, t = pillow(back_at, lambda A, B: np.broadcast_to(-palm, A.shape + (3,)), 33, 15, lambda A, B: (0.0035 + 0.0085 * roll((A + 1) / 2 * 4 % 1) ** 0.8) * k * np.sqrt(np.clip(1 - np.abs(B) ** 4, 0, 1)) * np.sqrt(np.clip(1 - np.abs(A) ** 16, 0, 1)) + 0.0005)
    parts.append(solid("back", P, t))
    pads.append(P)
    # The cuff: soft, wider than the wrist, gathered by its elastic.
    near = hand[np.abs((hand - wrist) @ arm - 0.02) < 0.02]
    rel = near - wrist
    rel = rel - np.outer(rel @ arm, arm)
    centre = wrist + rel.mean(0)
    e1 = unit(palm - arm * np.dot(palm, arm))
    e2 = np.cross(arm, e1)
    q = near - centre
    r1, r2 = np.abs(q @ e1).max() + 0.0075 * k, np.abs(q @ e2).max() + 0.0070 * k
    hs = np.linspace(-0.010 * k, 0.062 * k, 25)

    def cuff(a, y):
        t = (y + 0.010 * k) / (0.072 * k)
        swell = 0.0035 * k * np.sin(np.pi * t) + 0.0011 * k * np.sin(t * 2 * np.pi * 5) * smooth(0.45, 0.6, t)
        gather = 0.0007 * k * np.sin(a * 26) * smooth(0.45, 0.6, t)
        e = np.sqrt(np.clip(1 - np.abs(2 * t - 1) ** 12, 0, 1)) * 0.35 + 0.65
        return centre + arm * y[..., None] + e1 * ((r1 + swell + gather) * e * np.cos(a))[..., None] + e2 * ((r2 + swell + gather) * e * np.sin(a))[..., None]

    P, N, t = sheet(cuff, np.linspace(0, 2 * np.pi, 72, endpoint=False), hs, close_u=True)
    c0, c1 = len(P), len(P) + 1
    P = np.concatenate([P, [centre + arm * hs[0], centre + arm * hs[-1]]])
    nv = len(hs)
    t = t.tolist() + [[c0, ((i + 1) % 72) * nv, i * nv] for i in range(72)] + [[c1, i * nv + nv - 1, ((i + 1) % 72) * nv + nv - 1] for i in range(72)]
    parts.append(solid("cuff", P, t))
    # One skin.
    for o in parts:
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    m = o.modifiers.new("skin", "REMESH")
    m.mode, m.voxel_size, m.adaptivity = "VOXEL", 0.00155 * k, 0
    m = o.modifiers.new("soft", "SMOOTH")
    m.factor, m.iterations = 0.5, 3
    count = len(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.polygons) * 2
    m = o.modifiers.new("few", "DECIMATE")
    m.ratio = min(1.0, triangles / count)
    o = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = o.to_mesh()
    mesh.calc_loop_triangles()
    p = np.array([x.co[:] for x in mesh.vertices])
    n = np.array([x.normal[:] for x in mesh.vertices])
    tri = np.array([x.vertices[:] for x in mesh.loop_triangles])
    # Nothing inside the fist is ever seen: the handle fills it.
    d = p - g
    r = np.linalg.norm(d - np.outer(d @ u, u), axis=1)
    keep = ~((r[tri] < HANDLE * 0.93).all(axis=1) & (np.abs(d @ u)[tri] < 0.06).all(axis=1))
    tri = tri[keep]
    used = np.unique(tri)
    at = -np.ones(len(p), int)
    at[used] = np.arange(len(used))
    p, n, tri = p[used], n[used], at[tri]
    # Pads white, the leather between them a shade darker, a dark strap round the cuff.
    every = np.concatenate(pads)
    near = np.array([np.sqrt(((every - q) ** 2).sum(1).min()) for q in p])
    height = (p - wrist) @ arm
    round_wrist = height > 0.002
    colour = np.where((near < 0.0042)[:, None], np.array(WHITE), np.array(WHITE) * 0.62)
    colour = np.where(round_wrist[:, None], np.array(WHITE) * 0.9, colour)
    band = (height > 0.014 * k) & (height < 0.030 * k)
    colour = np.where(band[:, None], np.array(INK) * 2, colour)
    # The deeper a place lies between the ribs, the less light reaches it.
    return Piece(p, n, tri, colour, np.where(round_wrist, 0.9, 0.55), 0, *hangs(p, h, s, k)), h
