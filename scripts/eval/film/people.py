"""Makes the people the films are drawn with (film.ts), from MakeHuman's body, its ages and builds and
its skeleton, all CC0 (free for any use), as shipped inside the `anny` package on PyPI:

    pip download anny --no-deps && unzip anny-*.whl -d anny
    python3 -I scripts/eval/film/people.py anny/anny/data/mpfb2 scripts/eval/film/people

Nobody's likeness: every person is a mix of the shapes MakeHuman names (how old, how strong, how
heavy, how tall). Only its data files are read, none of its code. Out: `body.json`, the skin and how it hangs on the
joints, the same for everyone, and `<name>.json`, one person's points and joints (metres, standing).
"""
import base64
import gzip
import json
import os
import sys

import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
BODY = 13380  # the skin's points; the rest of the file is helpers, but for the eyeballs
EYES = (14598, 14742)

# How old: MakeHuman's "child" is about ten, "young" about twenty-five, "old" ninety.
PEOPLE = {
    "man": dict(gender=1.0, age={"young": 0.9, "old": 0.1}, muscle={"averagemuscle": 0.7, "maxmuscle": 0.3}, weight={"averageweight": 1.0}, race={"asian": 0.5, "caucasian": 0.5}, height=0.0),
    "woman": dict(gender=0.0, age={"young": 1.0}, muscle={"averagemuscle": 1.0}, weight={"averageweight": 0.9, "minweight": 0.1}, race={"african": 0.6, "caucasian": 0.4}, height=0.0),
    "boy": dict(gender=1.0, age={"child": 1.0}, muscle={"averagemuscle": 1.0}, weight={"averageweight": 1.0}, race={"asian": 1.0}, height=0.0),
    "teen": dict(gender=0.0, age={"child": 0.4, "young": 0.6}, muscle={"averagemuscle": 1.0}, weight={"averageweight": 0.7, "minweight": 0.3}, race={"caucasian": 1.0}, height=0.0),
    "veteran": dict(gender=1.0, age={"young": 0.35, "old": 0.65}, muscle={"averagemuscle": 1.0}, weight={"averageweight": 0.5, "maxweight": 0.5}, race={"caucasian": 0.6, "african": 0.4}, height=0.0),
}

points, uvs, faces, group, groups = [], [], [], "", []
for line in open(f"{SRC}/3dobjs/base.obj"):
    w = line.split()
    if not w:
        continue
    if w[0] == "v":
        points.append([float(x) for x in w[1:4]])
    elif w[0] == "vt":
        uvs.append([float(x) for x in w[1:3]])
    elif w[0] == "g":
        group = w[1]
    elif w[0] == "f":
        faces.append([tuple(int(i) - 1 for i in x.split("/")[:2]) for x in w[1:]])
        groups.append(group)
points = np.array(points)
where = json.load(open(f"{SRC}/mesh_metadata/basemesh_vertex_groups.json"))


def target(path, into, k):
    if k == 0:
        return
    with gzip.open(f"{SRC}/targets/macrodetails/{path}.target.gz", "rt") as f:
        for line in f:
            if line[:1] in "#\"" or not line.strip():
                continue
            i, x, y, z = line.split()
            into[int(i)] += k * np.array([float(x), float(y), float(z)])


def shape(p):
    v = points.copy()
    for g, kg in (("male", p["gender"]), ("female", 1 - p["gender"])):
        for a, ka in p["age"].items():
            for r, kr in p["race"].items():
                target(f"{r}-{g}-{a}", v, kg * ka * kr)
            for m, km in p["muscle"].items():
                for w, kw in p["weight"].items():
                    target(f"universal-{g}-{a}-{m}-{w}", v, kg * ka * km * kw)
    return v


def cube(v, name):
    (a, b), = where[f"joint-{name}"]
    return v[a : b + 1].mean(axis=0)


# The skeleton's 163 bones, gathered to the parts a figure is posed by.
PARTS = ["pelvis", "belly", "chest", "neck", "head"] + [f"{p}.{s}" for s in "LR" for p in ("shoulder", "upperarm", "forearm", "hand", "thigh", "shin", "foot")]


def part_of(bone):
    name, _, side = bone.partition(".")
    for start, part in (("clavicle", "shoulder"), ("shoulder", "shoulder"), ("upperarm", "upperarm"), ("lowerarm", "forearm"), ("wrist", "hand"), ("metacarpal", "hand"), ("finger", "hand"), ("upperleg", "thigh"), ("lowerleg", "shin"), ("foot", "foot"), ("toe", "foot")):
        if name.startswith(start):
            return f"{part}.{side}"
    if name in ("root", "pelvis", "spine05"):
        return "pelvis"
    if name in ("spine04", "spine03"):
        return "belly"
    if name in ("spine02", "spine01", "breast"):
        return "chest"
    return "neck" if name.startswith("neck") else "head"


weights = np.zeros((len(points), len(PARTS)))
for bone, ws in json.load(open(f"{SRC}/rigs/standard/weights.default.json"))["weights"].items():
    k = PARTS.index(part_of(bone))
    for i, w in ws:
        weights[int(i), k] += w

keep = list(range(BODY)) + list(range(*EYES))
new = {old: i for i, old in enumerate(keep)}
tris, tri_uv, eye = [], [], []
for f, g in zip(faces, groups):
    if not all(i in new for i, _ in f):
        continue
    for k in range(1, len(f) - 1):
        tris.append([new[f[0][0]], new[f[k][0]], new[f[k + 1][0]]])
        tri_uv.append(np.mean([uvs[f[j][1]] for j in (0, k, k + 1)], axis=0))
        eye.append(g.endswith("-eye"))
tris = np.array(tris)

top = np.argsort(-weights[keep], axis=1)[:, :4]
held = np.take_along_axis(weights[keep], top, axis=1)
held[len(range(BODY)) :] = [1, 0, 0, 0]
top[len(range(BODY)) :] = [PARTS.index("head")] * 4
held /= np.maximum(held.sum(axis=1, keepdims=True), 1e-9)
b64 = lambda a, t: base64.b64encode(np.ascontiguousarray(a).astype(t).tobytes()).decode()

os.makedirs(OUT, exist_ok=True)
json.dump({
    "from": "MakeHuman base mesh and default rig, CC0, by way of the anny package",
    "parts": PARTS,
    "triangles": b64(tris, "<u2"),
    "eye": b64(np.array(eye), "u1"),
    "bones": b64(top, "u1"),
    "weights": b64(np.round(held * 255), "u1"),
}, open(f"{OUT}/body.json", "w"))

for name, p in PEOPLE.items():
    v = shape(p) * 0.1  # decimetres
    v[:, 1] -= v[:BODY, 1].min()
    joints = {j: cube(v, j) for j in ("pelvis", "neck", "head", "head-2", "l-shoulder", "r-shoulder", "l-elbow", "r-elbow", "l-hand", "r-hand", "l-upper-leg", "r-upper-leg", "l-knee", "r-knee", "l-ankle", "r-ankle", "l-foot-1", "r-foot-1", "l-eye", "r-eye")}
    head = np.where(weights[:BODY, PARTS.index("head")] > 0.9)[0]
    joints["nose"] = v[head[np.argmax(v[head, 2])]]
    tall = float(v[:BODY, 1].max())
    json.dump({"tall": round(tall, 4), "points": b64(np.round(v[keep] * 10000), "<i2"), "joints": {k: [round(float(x), 4) for x in q] for k, q in joints.items()}}, open(f"{OUT}/{name}.json", "w"))
    print(name, f"{tall:.2f} m", {k: [round(float(x), 2) for x in joints[k]] for k in ("nose", "l-shoulder", "l-elbow", "l-hand", "l-upper-leg", "l-knee", "l-ankle")})
