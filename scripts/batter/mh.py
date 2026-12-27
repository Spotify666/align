"""Reads MakeHuman's body, ages and builds, skeleton, clothes and shoes (all CC0, free for any use), as
packed in the `ara3d-data` package on npm (its assets/LICENSE.txt names the sources). Data only: none
of its code is run."""
import gzip
import json
import struct

import numpy as np

KINDS = {"Uint32Array": "<u4", "Float32Array": "<f4", "Uint8Array": "u1", "Uint16Array": "<u2"}


def pack(path):
    raw = open(path, "rb").read()
    data = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
    size = struct.unpack_from("<I", data, 4)[0]
    head = json.loads(data[8 : 8 + size])
    out = {a["name"]: np.frombuffer(data, KINDS[a["type"]], a["length"], 8 + size + a["offset"]) for a in head["arrays"]}
    return head["meta"], out


class Body:
    """The base body: its points for any mix of ages and builds, its bones, and how its skin hangs on them."""

    def __init__(self, assets):
        self.assets = assets
        self.meta, b = pack(f"{assets}/base.pack")
        self.rest = b["positions"].reshape(-1, 3).astype(np.float64)
        self.faces = b["faceVerts"].reshape(-1, 4)
        self.face_uvs = b["faceUVs"].reshape(-1, 4)
        self.uvs = b["uvs"].reshape(-1, 2)
        self.bones = self.meta["bones"]
        names = [x["name"] for x in self.bones]
        self.weights = np.zeros((len(self.rest), len(names)))
        at, bone, w = b["wOff"], b["wBone"], b["wVal"]
        for i in range(len(self.rest)):
            for k in range(at[i], at[i + 1]):
                self.weights[i, bone[k]] += w[k]
        self.regions = b["regions"]
        self.names = names
        t, d = pack(f"{assets}/targets.pack")
        self.targets, self.t = t["targets"], d

    def shaped(self, mix):
        """The body's points with each named shape added by its share."""
        v = self.rest.copy()
        for name, k in mix.items():
            if not k:
                continue
            start, count, scale = self.targets[name]
            s = slice(start, start + count)
            # Kept as running differences: each number is how far it is from the one before it.
            step = [self.t[a + "lo"][s].astype(np.int64) | (self.t[a + "hi"][s].astype(np.int64) << 8) for a in "xyz"]
            d = np.stack([np.cumsum(x).astype(np.uint16).astype(np.int16) for x in step], 1)
            v[np.cumsum(self.t["idx"][s].astype(np.int64)) & 0xFFFF] += k * scale * d
        return v

    def joint(self, v, name):
        return v[self.meta["joints"][name]].mean(axis=0)


def person(gender, age, muscle, weight, race, height=None, extra=None):
    """MakeHuman's own way of mixing: every named shape by the product of its shares."""
    mix = {}
    add = lambda n, k: mix.__setitem__(n, mix.get(n, 0) + k)
    for g, kg in (("male", gender), ("female", 1 - gender)):
        for a, ka in age.items():
            for r, kr in race.items():
                add(f"macrodetails/{r}-{g}-{a}", kg * ka * kr)
            for m, km in muscle.items():
                for w, kw in weight.items():
                    k = kg * ka * km * kw
                    add(f"macrodetails/universal-{g}-{a}-{m}-{w}", k)
                    for h, kh in (height or {}).items():
                        add(f"macrodetails/height/{g}-{a}-{m}-{w}-{h}", k * kh)
    for n, k in (extra or {}).items():
        add(n, k)
    return mix


class Worn:
    """Something fitted to the body: clothes, shoes, eyes, brows. It follows the body it is put on."""

    def __init__(self, assets, file):
        self.meta, a = pack(f"{assets}/proxies/{file}.pack")
        self.refs = a["refs"].reshape(-1, 3)
        self.w = a["weights"].reshape(-1, 3).astype(np.float64)
        self.offsets = a["offsets"].reshape(-1, 3).astype(np.float64)
        self.hides = a["deleteVerts"]
        self.faces, self.face_uvs = [], []
        at = 0
        for n in a["faceSizes"].tolist():
            self.faces.append(a["faceVerts"][at : at + n])
            self.face_uvs.append(a["faceUVs"][at : at + n])
            at += n
        self.uvs = a["uvs"].reshape(-1, 2)

    def on(self, v):
        scale = np.array([abs(v[a][i] - v[b][i]) / d for i, (a, b, d) in enumerate(self.meta["scale"])])
        return (v[self.refs] * self.w[..., None]).sum(axis=1) + self.offsets * scale

    def hang(self, weights):
        w = (weights[self.refs] * np.abs(self.w)[..., None]).sum(axis=1)
        return w / np.maximum(w.sum(axis=1, keepdims=True), 1e-9)
