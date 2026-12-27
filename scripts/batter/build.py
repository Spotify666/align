"""Makes the batter the site draws (public/art/batter): a real body in cricket kit, for a grown player, a
teenager and a child, ready to be posed from tracked joints (src/lib/batter-rig.ts).

    npm pack ara3d-data && tar -xzf ara3d-data-*.tgz        # MakeHuman's body, skins and clothes, CC0
    python3.13 -m venv studio && studio/bin/pip install bpy pillow scipy
    studio/bin/python scripts/batter/build.py package/assets public/art/batter

The kit (helmet, grille, pads, gloves, guard, bat) is Aline's own, modelled in kit.py and gloves.py; what he is
painted with is in paint.py, and how the light reaches into the folds of it in shade.py.
"""
import gzip
import hashlib
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gloves  # noqa: E402
import kit  # noqa: E402
import paint  # noqa: E402
import shade  # noqa: E402
from mh import Body  # noqa: E402
from people import BODY, BONES, PEOPLE, eased, four, gathered, rest_joints, wardrobe  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GIRTH = {"adult": 1.0, "teen": 0.93, "child": 0.80}  # how thick a leg, an arm, a glove is against a grown player's
EASE = {"skin": 0.42, "whites": 0.24}  # how fast skin and cloth may pass from one bone to the next, a centimetre
BAT_TALL = 1.75  # the height a full-size bat (86 cm) is drawn for: a smaller batter's is smaller with them


class Mesh:
    """One material's triangles: corners that share a point and a place in the picture are one."""

    def __init__(self, faces, face_uvs, uvs, hang):
        tris, tuv = [], []
        for f, u in zip(faces, face_uvs):
            for k in range(1, len(f) - 1):
                if len({f[0], f[k], f[k + 1]}) == 3:
                    tris += [f[0], f[k], f[k + 1]]
                    tuv += [u[0], u[k], u[k + 1]]
        pairs, at = np.unique(np.stack([tris, tuv], 1), axis=0, return_inverse=True)
        # A picture's first row is its top; MakeHuman counts from the bottom.
        self.src, self.uv, self.tri = pairs[:, 0].astype(np.int64), uvs[pairs[:, 1]] * [1, -1] + [0, 1], at.reshape(-1, 3)
        w = hang[self.src]
        self.bone = np.argsort(-w, axis=1, kind="stable")[:, :4]
        self.weight = np.take_along_axis(w, self.bone, axis=1)
        self.weight /= self.weight.sum(axis=1, keepdims=True)

    def normals(self, p):
        """Smooth all over: a seam in the picture is not a crease in the cloth."""
        q = p[self.src][self.tri]
        n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        total = np.zeros_like(p)
        for k in range(3):
            np.add.at(total, self.src[self.tri[:, k]], n)
        out = total[self.src]
        return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


class Hard:
    """Kit: pieces that don't bend, each point with one bone, a colour and a shine of its own."""

    def __init__(self, pieces):
        self.tri, self.bone, self.two, self.mix, self.colour, self.shine = [], [], [], [], [], []
        at = 0
        for q in pieces:
            assert len(q.two) == len(q.mix) == len(q.n) == len(q.c) == len(q.r) == len(q.m) == len(q.p), q.bone
            self.tri.append(q.t + at)
            self.bone += [BONES.index(q.bone)] * len(q.p)
            self.two += [BONES.index(b) for b in q.two]
            self.mix.append(q.mix)
            self.colour.append(q.c)
            self.shine.append(np.stack([q.r, q.m], 1))
            at += len(q.p)
        self.tri, self.colour, self.shine = np.concatenate(self.tri), np.concatenate(self.colour), np.concatenate(self.shine)
        self.count = at


def openings(faces, p, joints):
    """How far each point of the whites is from the collar and from a sleeve's end, and whether it is the shirt's."""
    count = {}
    link = np.arange(len(p))

    def root(i):
        while link[i] != i:
            link[i] = link[link[i]]
            i = link[i]
        return i

    for f in faces:
        for a, b in zip(f, [*f[1:], f[0]]):
            count[(min(a, b), max(a, b))] = count.get((min(a, b), max(a, b)), 0) + 1
            link[root(a)] = root(b)
    rim = [e for e, n in count.items() if n == 1]
    loops = {i: i for e in rim for i in e}

    def end(i):
        while loops[i] != i:
            i = loops[i]
        return i

    for a, b in rim:
        loops[end(a)] = end(b)
    rings = {}
    for i in loops:
        rings.setdefault(end(i), []).append(i)
    rings = [np.array(r) for r in rings.values() if len(r) > 5]
    near = lambda at: min(rings, key=lambda r: np.linalg.norm(p[r].mean(axis=0) - at))
    collar = near(joints["neck1"] + [0, 0.02, 0.02])
    sleeves = [near(joints[f"arm1.{s}"] * 0.4 + joints[f"fore1.{s}"] * 0.6) for s in "LR"]
    far = lambda r: np.sqrt(((p[:, None] - p[r][None]) ** 2).sum(-1).min(axis=1))
    piece = np.array([root(i) for i in range(len(p))])
    return far(collar), np.minimum(far(sleeves[0]), far(sleeves[1])), piece == root(collar[0]), [collar, *sleeves]


def normals_of(body, v):
    n = np.zeros_like(v)
    for f in body.faces:
        if f.max() < BODY:
            n[f] += np.cross(v[f[2]] - v[f[0]], v[f[3]] - v[f[1]])
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def covered(body, v, whites, rings):
    """The skin the shirt lies over: what is well inside is left out, and the rest is laid a little under the cloth."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    cloth = whites.on(v)
    tree = BVHTree.FromPolygons(cloth.tolist(), [f.tolist() for f in whites.faces])
    n = normals_of(body, v)
    edge = cloth[np.concatenate(rings)]
    under, deep = np.zeros(BODY, bool), np.zeros(BODY, bool)
    for i in range(BODY):
        at = Vector(v[i] - n[i] * 0.08)
        hit = tree.ray_cast(at, Vector(n[i]), 0.55)
        if hit[0] is not None:
            under[i] = True
            deep[i] = np.sqrt(((edge - v[i]) ** 2).sum(1).min()) > 0.32
    return under, deep


def base(assets, body):
    """The skin, eyes, whites and shoes for every person: { mesh name: Mesh }, { person: { points, joints } }."""
    hang = gathered(body)
    worn = wardrobe(assets)
    grown = body.shaped(PEOPLE["adult"])
    at_rest = rest_joints(body, grown, worn["shoes"].on(grown))
    *_, rings = openings([f.tolist() for f in worn["whites"].faces], worn["whites"].on(grown), at_rest)
    stand = {k: q * 0.1 for k, q in at_rest.items()}
    under, deep = covered(body, grown, worn["whites"], rings)
    hidden = np.zeros(len(body.rest), bool)
    for w in (worn["whites"], worn["shoes"]):
        hidden[w.hides] = True
    hidden[:BODY] |= deep
    hands = hang[:, [BONES.index("hand.L"), BONES.index("hand.R")]].sum(axis=1) > 0.6  # in gloves
    keep = [i for i, f in enumerate(body.faces) if f.max() < BODY and not hidden[f].any() and not hands[f].all()]
    skin = body.faces[keep].tolist()
    meshes = {"skin": Mesh(skin, body.face_uvs[keep].tolist(), body.uvs, four(eased(hang, skin, grown * 0.1, stand, EASE["skin"])))}
    for name, w in worn.items():
        h = w.hang(hang)
        if name == "whites":
            h = four(eased(h, w.faces, w.on(grown) * 0.1, stand, EASE["whites"]))
        if name in ("eyes", "brows"):
            h = np.zeros_like(h)
            h[:, BONES.index("head")] = 1
        meshes[name] = Mesh([f.tolist() for f in w.faces], [f.tolist() for f in w.face_uvs], w.uvs, h)
    people = {}
    for who, mix in PEOPLE.items():
        v = body.shaped(mix)
        shoes = worn["shoes"].on(v)
        skin = v.copy()
        skin[:BODY] -= (normals_of(body, v)[:BODY] * 0.07) * under[:, None]
        floor = shoes[:, 1].min()
        joints = {k: p * 0.1 for k, p in rest_joints(body, v, shoes).items()}
        points = {"skin": skin * 0.1, **{k: w.on(v) * 0.1 for k, w in worn.items()}}
        for p in [*points.values()]:
            p[:, 1] -= floor * 0.1
        for p in joints.values():
            p[1] -= floor * 0.1
        # Short hair stands a few millimetres off the head.
        points["skin"][:BODY] += normals_of(body, v)[:BODY] * 0.006 * paint.hair(points["skin"][:BODY], joints)[:, None]
        tall = points["skin"][:BODY, 1].max()
        people[who] = {"tall": float(tall), "points": points, "joints": joints}
    return meshes, people


def hand_frame(j, s):
    g = j[f"grip.{s}"]
    u = kit.unit(j[f"gripEnd.{s}"] - g)
    d = g - j[f"hand.{s}"]
    size = float(np.linalg.norm(d))
    d = kit.unit(d - u * np.dot(d, u))
    return g, np.stack([u, d, np.cross(u, d)], 1), size


def dressed(body, people, fine=1, fingers=4200):
    """Each person's kit. Everything but the gloves is modelled for its wearer; the gloves are a grown
    player's, sized to each hand, so that every person's points are the same ones moved."""
    out = {}
    grown = people["adult"]["joints"]
    v = body.shaped(PEOPLE["adult"])
    hands = {s: gloves.glove(body, v, grown, s, 1.0, fingers)[0] for s in "LR"}
    for who, p in people.items():
        j, k = p["joints"], GIRTH[who]
        skin = p["points"]["skin"][:BODY]
        cloth = p["points"]["whites"].copy()
        body_kit, guards = [], {}
        for s in "LR":
            pieces, shape = kit.pad(j, s, cloth, k, fine)
            body_kit += pieces
            p["points"]["whites"] = kit.tuck(p["points"]["whites"], shape, j)
            guards[s] = kit.guard(j, s, skin, k, fine)
        pieces, _ = kit.helmet(skin, j, fine)
        body_kit += pieces
        for s in "LR":
            (g0, F0, k0), (g1, F1, k1) = hand_frame(grown, s), hand_frame(j, s)
            q, by = hands[s], k1 / k0
            R = F1 @ F0.T
            body_kit.append(kit.Piece((q.p - g0) @ R.T * by + g1, q.n @ R.T, q.t, q.c, q.r, q.m, q.bone, (q.two, q.mix)))
        bat = kit.bat(fine)
        for q in bat:
            q.p = q.p * p["tall"] / BAT_TALL
        out[who] = {"kit": body_kit, "guardL": guards["L"], "guardR": guards["R"], "bat": bat}
    return out


def lit(meshes, person, kits):
    """How much light reaches each point of every mesh, standing at rest with a handle in each fist."""
    parts = {}
    for name, m in meshes.items():
        used, tri = np.unique(m.src[m.tri], return_inverse=True)
        parts[name] = (person["points"][name][used], tri.reshape(-1, 3), used)
    for name in ("kit", "guardL", "guardR"):
        hard = Hard(kits[name])
        parts[name] = (np.concatenate([q.p for q in kits[name]]), hard.tri, None)
    j = person["joints"]
    sticks = []
    for s in "LR":
        u = kit.unit(j[f"gripEnd.{s}"] - j[f"grip.{s}"])
        p, _, t = kit.tube(np.stack([j[f"grip.{s}"] + u * d for d in np.linspace(-0.12, 0.12, 6)]), 0.0165, 16)
        sticks.append((p, t))
    seen = shade.reaching({k: v[:2] for k, v in parts.items() if k not in ("eyes", "brows")}, sticks)
    out = {}
    for name, m in meshes.items():
        if name not in seen:
            out[name] = np.ones(len(m.src))
            continue
        whole = np.ones(len(person["points"][name]))
        whole[parts[name][2]] = seen[name]
        out[name] = whole[m.src]
    for name in ("kit", "guardL", "guardR"):
        out[name] = seen[name]
    out["bat"] = np.ones(sum(len(q.p) for q in kits["bat"]))
    return out


def write(folder, who, person, meshes, kits, light, pictures):
    """One person's file: a header in JSON, then the numbers and the pictures. Points are ten-thousandths of
    the person's height. The whole is packed (gzip), as a phone unpacks it itself."""
    blobs, at = [], 0
    head = {"bones": BONES, "tall": round(person["tall"], 4), "joints": {k: [round(float(x) / person["tall"], 5) for x in q] for k, q in person["joints"].items()}, "meshes": {}, "pictures": {}}

    def put(a, t=None):
        nonlocal at
        raw = a if t is None else np.ascontiguousarray(a).astype(t).tobytes()
        raw += b"\0" * (-len(raw) % 4)
        blobs.append(raw)
        at += len(raw)
        return at - len(raw)

    shape = lambda q: {"at": put(np.round(q / person["tall"] * 10000), "<i2")}
    for name, m in meshes.items():
        w = np.round(m.weight * 255).astype(int)
        w[:, 0] += 255 - w.sum(axis=1)
        head["meshes"][name] = {"points": len(m.src), "corners": int(m.tri.size), "index": put(m.tri, "<u2"), "uv": put(np.round(np.clip(m.uv, 0, 1) * 65535), "<u2"), "bone": put(m.bone, "u1"), "weight": put(w, "u1"),
                                **shape(person["points"][name][m.src]), "normal": put(np.round(m.normals(person["points"][name]) * 127), "i1"), "light": put(np.round(np.clip(light[name], 0, 1) * 255), "u1")}
    for name, pieces in kits.items():
        m = Hard(pieces)
        q = np.concatenate([x.p for x in pieces])
        assert np.isfinite(q).all(), (who, name)
        head["meshes"][name] = {"points": m.count, "corners": int(m.tri.size), "index": put(m.tri, "<u2"), "one": put(np.array(m.bone), "u1"), "two": put(np.array(m.two), "u1"), "mix": put(np.round(np.concatenate(m.mix) * 255), "u1"), "colour": put(np.round(np.clip(m.colour, 0, 1) ** (1 / 2.2) * 255), "u1"), "shine": put(np.round(np.clip(m.shine, 0, 1) * 255), "u1"),
                                **shape(q), "normal": put(np.round(np.nan_to_num(np.concatenate([x.n for x in pieces])) * 127), "i1"), "light": put(np.round(np.clip(light[name], 0, 1) * 255), "u1")}
    for name, raw in pictures.items():
        head["pictures"][name] = [put(raw), len(raw)]
    text = json.dumps(head, separators=(",", ":")).encode()
    text += b" " * (-(len(text) + 4) % 4)
    raw = len(text).to_bytes(4, "little") + text + b"".join(blobs)
    packed = gzip.compress(raw, 9, mtime=0)
    name = f"{who}.{hashlib.sha256(raw).hexdigest()[:10]}.bin"
    with open(f"{folder}/{name}", "wb") as f:
        f.write(packed)
    print(name, f"{person['tall']:.2f} m", round(len(raw) / 1000), "KB,", round(len(packed) / 1000), "KB packed; pictures", {k: round(len(v) / 1000) for k, v in pictures.items()})
    return name


def painted(assets, body, meshes, people):
    worn = wardrobe(assets)
    grown = people["adult"]
    j, p = grown["joints"], grown["points"]
    faces = [f.tolist() for f in worn["whites"].faces]
    collar, sleeves, shirt, _ = openings(faces, p["whites"], j)
    skin, _ = paint.skin(assets, meshes["skin"], p["skin"], j)
    cloth, on = paint.whites(meshes["whites"], p["whites"], j, (collar, sleeves, shirt))
    shoe, _ = paint.shoes(meshes["shoes"], p["shoes"], j)
    eyes = paint.cropped(assets, "eyes_brown.png", meshes["eyes"], (128, 128))
    brows = paint.cropped(assets, "eyebrows_eyebrow008.png", meshes["brows"], (256, 64))
    return {"skin": paint.webp(skin, 82), "whites": paint.webp(cloth, 80), "folds": paint.webp(paint.folds(assets, on), 82), "shoes": paint.webp(shoe, 80), "eyes": paint.webp(eyes, 85), "brows": paint.webp(brows, 85)}


if __name__ == "__main__":
    assets, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    body = Body(assets)
    meshes, people = base(assets, body)
    pictures = painted(assets, body, meshes, people)
    kits = dressed(body, people)
    light = lit(meshes, people["adult"], kits["adult"])
    for name, m in meshes.items():
        print(name, len(m.src), "points", len(m.tri), "triangles")
    for name, pieces in kits["adult"].items():
        print(name, sum(len(q.p) for q in pieces), "points", sum(len(q.t) for q in pieces), "triangles")
    for old in os.listdir(out):
        if old.endswith(".bin"):
            os.remove(f"{out}/{old}")
    names = {who: write(out, who, person, meshes, kits[who], light, pictures) for who, person in people.items()}
    # The names say what is in the files, so a phone may keep each for good (next.config.ts).
    with open(f"{ROOT}/src/lib/batter-files.ts", "w") as f:
        f.write("// Made by scripts/batter/build.py: the batter's files in public/art/batter, named by what is in them.\nexport const BATTER_FILES = " + json.dumps(names) + " as const;\n")
