"""What the batter is painted with. The skin is a mix of MakeHuman's own (CC0) with short dark hair; the whites
and the shoes are painted here from nothing, by where on the body each speck lies, so no maker's mark or
stripe is on either. Pictures are kept the way WebGL reads them: the first row is the top."""
import io

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
SKINS = {"skin_young_asian_male.jpg": 0.42, "skin_young_african_male.jpg": 0.33, "skin_young_caucasian_male.jpg": 0.25}
NAVY = np.array([0.105, 0.135, 0.20])
CLOTH = np.array([0.945, 0.935, 0.905])
NAPE = -0.104  # where the hair ends at the back of the neck, metres below the eyes of a grown player


def hair(p, joints):
    """How far into the hair each point of the skin is, 0 at its edge to 1, on the back of the head."""
    eye = (joints["eye.L"] + joints["eye.R"]) / 2
    k = (joints["head"][1] - joints["neck1"][1]) / 0.1
    y = (p[:, 1] - eye[1]) / k
    return smooth(NAPE, NAPE + 0.035, y) * smooth(joints["head"][2] + 0.012, joints["head"][2] - 0.006, p[:, 2]) * (p[:, 1] > joints["neck1"][1])


def lay(mesh, values, size):
    """Each triangle's values drawn in its place in the picture, and which specks have one."""
    out = np.zeros((size, size, values.shape[1]))
    on = np.zeros((size, size), bool)
    uv = mesh.uv * size - 0.5
    for t in mesh.tri:
        a, b, c = uv[t]
        lo, hi = np.floor(np.minimum(np.minimum(a, b), c)).astype(int), np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        x0, y0, x1, y1 = max(lo[0], 0), max(lo[1], 0), min(hi[0], size - 1), min(hi[1], size - 1)
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9 or x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        v = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / det
        w = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / det
        inside = (v >= -0.02) & (w >= -0.02) & (v + w <= 1.02)
        if not inside.any():
            continue
        q = values[t[0]] * (1 - v - w)[..., None] + values[t[1]] * v[..., None] + values[t[2]] * w[..., None]
        out[Y[inside], X[inside]] = q[inside]
        on[Y[inside], X[inside]] = True
    return out, on


def spread(picture, on):
    """Past the edge of each piece the colour carries on, so that no seam shows a line."""
    near = ndimage.distance_transform_edt(~on, return_distances=False, return_indices=True)
    return picture[near[0], near[1]]


def webp(picture, quality):
    a = np.round(np.clip(picture, 0, 1) * 255).astype(np.uint8)
    f = io.BytesIO()
    Image.fromarray(a).save(f, "WEBP", quality=quality, method=6)
    return f.getvalue()


def load(assets, name, size):
    return np.asarray(Image.open(f"{assets}/textures/{name}").convert("RGB").resize((size, size), Image.LANCZOS)) / 255


def noise(shape, cell, seed):
    r = np.random.default_rng(seed).random((shape[0] // cell[0] + 3, shape[1] // cell[1] + 3))
    y, x = np.meshgrid(np.arange(shape[0]) / cell[0], np.arange(shape[1]) / cell[1], indexing="ij")
    return ndimage.map_coordinates(r, [y, x], order=1)


def skin(assets, mesh, points, joints, size=1024):
    """The face and arms, with short hair: dark over the scalp, thinning to nothing at the nape and the temples."""
    p, on = lay(mesh, points[mesh.src], size)
    base = sum(load(assets, n, size) * w for n, w in SKINS.items())
    grey = base.mean(axis=2, keepdims=True)
    base = np.clip(grey + (base - grey) * 0.86, 0, 1) * [1.0, 1.0, 1.02]
    eye = (joints["eye.L"] + joints["eye.R"]) / 2
    x, y, z = p[..., 0], p[..., 1] - eye[1], p[..., 2]
    head = joints["head"]
    ear = head[2] + 0.004
    # Behind the ear down to the nape; in front of it a short sideburn; over the brow at the front.
    line = np.where(z < ear, NAPE + 0.016 * smooth(0.0, 0.05, np.abs(x)), np.where(z < ear + 0.028, -0.028, 0.062))
    line = ndimage.gaussian_filter(line, 3)
    strand = noise((size, size), (9, 2), 1) * 0.6 + noise((size, size), (5, 1), 2) * 0.4
    k = smooth(-0.016, 0.022, y - line + (strand - 0.5) * 0.020)
    hair = np.array([0.050, 0.042, 0.040]) * (0.65 + 0.9 * strand[..., None])
    base = base * (1 - 0.95 * k[..., None]) + hair * 0.95 * k[..., None]
    return spread(base, on), on


def whites(mesh, points, joints, edges, size=1024):
    """Cream-white cloth with a navy collar and a fine navy line down the outside of the leg."""
    collar, sleeves, shirt = edges
    seam = points[:, 0:0]
    p, on = lay(mesh, np.concatenate([points, collar[:, None], sleeves[:, None], shirt[:, None].astype(float), seam], 1)[mesh.src], size)
    c = np.broadcast_to(CLOTH, (size, size, 3)).copy()
    top = p[..., 5] > 0.5
    ink = lambda m: c.__setitem__(slice(None), c * (1 - m[..., None]) + NAVY * m[..., None])
    ink(smooth(0.0135, 0.0115, p[..., 3]) * top)
    ink((smooth(0.0225, 0.0205, p[..., 4]) * smooth(0.0145, 0.0165, p[..., 4])) * top)
    weave = 0.985 + 0.03 * noise((size, size), (2, 2), 3)
    c *= weave[..., None]
    return spread(c, on), on


def folds(assets, on, size=1024):
    """The cloth's folds, from the garment's own picture of them; anything as fine as print is smoothed away."""
    n = load(assets, "outfit_male_casualsuit06_normal.jpg", size)
    soft = ndimage.gaussian_filter(n, (5, 5, 0))
    y = np.arange(size)[:, None] / size
    shirt = smooth(0.445, 0.425, y)[..., None]
    n = n * (1 - shirt) + soft * shirt
    return np.where(on[..., None], n, [0.5, 0.5, 1.0])


def shoes(mesh, points, joints, size=512):
    """White leather, a grey rubber sole, a navy heel tab, laces."""
    side = points[:, 0] > 0
    t, h, x = np.zeros(len(points)), points[:, 1], np.zeros(len(points))
    for s, m in (("L", side), ("R", ~side)):
        heel, toe = joints[f"heel.{s}"], joints[f"toeTip.{s}"]
        way = toe - heel
        long = np.linalg.norm(way)
        way = way / long
        q = points[m] - heel
        t[m], x[m] = q @ way / long, q @ np.array([way[2], 0, -way[0]]) / long
    p, on = lay(mesh, np.stack([t, h, x], 1)[mesh.src], size)
    t, h, x = p[..., 0], p[..., 1], np.abs(p[..., 2])
    c = np.broadcast_to(np.array([0.90, 0.895, 0.88]), (size, size, 3)).copy()

    def ink(m, colour):
        c[:] = c * (1 - m[..., None]) + np.array(colour) * m[..., None]

    # Stitched panels: a toe cap and a quarter, drawn as fine grey lines.
    line = lambda d, w: smooth(w, w * 0.45, np.abs(d))
    ink(line(t - 0.80 + 2.2 * (x - 0.05) ** 2 * 10, 0.006) * (h > 0.03), [0.62, 0.62, 0.62])
    ink(line(t - 0.44 - 1.6 * (h - 0.06), 0.007) * (h > 0.03), [0.62, 0.62, 0.62])
    laces = (t > 0.46) & (t < 0.74) & (x < 0.058) & (h > 0.045)
    ink(laces * smooth(0.35, 0.5, np.abs(((t - 0.46) / 0.28 * 6) % 1 - 0.5) * 2), [0.45, 0.46, 0.48])
    ink(smooth(0.14, 0.12, t) * (h > 0.055), NAVY)
    ink(smooth(0.0265, 0.0235, h), [0.62, 0.62, 0.61])
    ink(smooth(0.0265, 0.0245, h) * smooth(0.0215, 0.0235, h), [0.35, 0.36, 0.38])
    ink(smooth(0.006, 0.004, h), [0.26, 0.26, 0.27])
    return spread(c, on), on


def cropped(assets, name, mesh, size):
    """A small picture cut to the part of it that is used: the picture, and the mesh's places in it."""
    im = Image.open(f"{assets}/textures/{name}").convert("RGBA")
    lo, hi = mesh.uv.min(axis=0), mesh.uv.max(axis=0)
    pad = (hi - lo) * 0.02
    lo, hi = np.clip(lo - pad, 0, 1), np.clip(hi + pad, 0, 1)
    w, h = im.size
    part = im.crop((int(lo[0] * w), int(lo[1] * h), int(np.ceil(hi[0] * w)), int(np.ceil(hi[1] * h)))).resize(size, Image.LANCZOS)
    mesh.uv = (mesh.uv - lo) / (hi - lo)
    return np.asarray(part) / 255
