"""The people the batter is drawn as, and what they wear: a grown player, a teenager and a child, each a
mix of the ages and builds MakeHuman names (nobody's likeness). mh.py reads the shapes; build.py writes
them out for the site."""
import numpy as np

from mh import Worn, person

BODY = 13380  # the skin's points: the rest of the base mesh is helpers

SKIN = {"asian": 0.45, "african": 0.35, "caucasian": 0.2}


def athlete(k):
    """A batter's build (the owner, 2026-12-26: "physically good, athlete body"): broad shoulders over
    narrow hips, a flat stomach, strong forearms and legs."""
    both = lambda name, by: {f"armslegs/{s}-{name}": by * k for s in "lr"}
    return {
        "torso/torso-vshape-incr": 0.55 * k, "torso/torso-muscle-pectoral-incr": 0.3 * k, "torso/torso-muscle-dorsi-incr": 0.4 * k, "stomach/stomach-tone-incr": 0.6 * k,
        "hip/hip-scale-horiz-decr": 0.35 * k, "neck/neck-scale-horiz-incr": 0.25 * k, "head/head-square": 0.35 * k,
        **both("upperarm-shoulder-muscle-incr", 0.5), **both("upperarm-muscle-incr", 0.35), **both("lowerarm-muscle-incr", 0.6), **both("upperleg-muscle-incr", 0.4), **both("lowerleg-muscle-incr", 0.4),
    }


PEOPLE = {
    "adult": person(1.0, {"young": 1.0}, {"averagemuscle": 0.35, "maxmuscle": 0.65}, {"averageweight": 0.9, "minweight": 0.1}, SKIN, {"maxheight": 0.12}, athlete(1)),
    "teen": person(1.0, {"child": 0.3, "young": 0.7}, {"averagemuscle": 0.8, "maxmuscle": 0.2}, {"averageweight": 0.8, "minweight": 0.2}, SKIN, None, athlete(0.4)),
    "child": person(1.0, {"child": 1.0}, {"averagemuscle": 1.0}, {"averageweight": 0.9, "minweight": 0.1}, SKIN),
}

# The bones a pose moves, gathered from the body's 163.
SIDE = ["clavicle", "shoulder", "arm1", "arm2", "fore1", "fore2", "hand", "fist", "thigh1", "thigh2", "shin1", "shin2", "foot", "toe"]
BONES = ["pelvis", "spine5", "spine4", "spine3", "spine2", "spine1", "neck1", "neck2", "head"] + [f"{b}.{s}" for s in "LR" for b in SIDE] + ["bat"]
_START = [("clavicle", "clavicle"), ("shoulder", "shoulder"), ("upperarm01", "arm1"), ("upperarm02", "arm2"), ("lowerarm01", "fore1"), ("lowerarm02", "fore2"), ("wrist", "hand"), ("metacarpal", "hand"), ("finger", "hand"), ("upperleg01", "thigh1"), ("upperleg02", "thigh2"), ("lowerleg01", "shin1"), ("lowerleg02", "shin2"), ("foot", "foot"), ("toe", "toe")]
_MIDDLE = {"root": "pelvis", "pelvis": "pelvis", "spine05": "spine5", "spine04": "spine4", "spine03": "spine3", "spine02": "spine2", "breast": "spine2", "spine01": "spine1", "neck01": "neck1", "neck02": "neck2", "neck03": "neck2"}


def bone_of(name):
    base, _, side = name.partition(".")
    if base in _MIDDLE:
        return _MIDDLE[base]
    for start, bone in _START:
        if base.startswith(start):
            return f"{bone}.{side}"
    return "head"


def gathered(body):
    """How the skin hangs on BONES."""
    w = np.zeros((len(body.rest), len(BONES)))
    for k, name in enumerate(body.names):
        w[:, BONES.index(bone_of(name))] += body.weights[:, k]
    s = w.sum(axis=1, keepdims=True)
    return w / np.where(s > 0, s, 1)


def eased(w, faces, p, joints, most):
    """The same hang, changing by no more than `most` a centimetre along the cloth (or skin) from any point to the next:
    under an arm and between the legs one point hung on the arm and the next on the ribs, so when the arm went
    forward the two came apart and the cloth between them tore into a sheet. A point holds on to four bones at most
    (build.py), so the two halves of a thigh or an upper arm are first shared out by how far along it the point is."""
    w = w.copy()
    for limb, end in (("thigh", "shin1"), ("arm", "fore1")):
        for s in "LR":
            one, two = BONES.index(f"{limb}1.{s}"), BONES.index(f"{limb}2.{s}")
            a, b = joints[f"{limb}1.{s}"], joints[f"{end}.{s}"]
            t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)) / 0.75 - 0.25, 0, 1)
            both, t = w[:, one] + w[:, two], t * t * (3 - 2 * t)
            w[:, one], w[:, two] = both * (1 - t), both * t
    edges = np.unique(np.sort(np.concatenate([np.stack([f, np.roll(f, -1)], 1) for f in map(np.asarray, faces)]), axis=1), axis=0)
    edges = edges[edges[:, 0] != edges[:, 1]]
    edges = np.concatenate([edges, edges[:, ::-1]])
    a, b = edges[np.argsort(edges[:, 0], kind="stable")].T
    points, starts = np.unique(a, return_index=True)
    held = np.where(w[points].any(axis=0))[0]
    whole, w = w, w[:, held].astype(np.float32)
    near = (1 / np.maximum(np.linalg.norm(p[a] - p[b], axis=1) * 100, 0.15)).astype(np.float32)  # one over centimetres
    total = np.add.reduceat(near, starts)[:, None]
    for _ in range(600):
        worst = np.maximum.reduceat(np.abs(w[a] - w[b]).sum(axis=1) * near, starts)
        if worst.max() <= most * 1.05:
            break
        t = np.clip((worst / most - 1) * 2, 0, 1)[:, None] * 0.6
        mean = np.add.reduceat(w[b] * near[:, None], starts, axis=0) / total
        w[points] = w[points] * (1 - t) + mean * t
    whole[:, held] = w
    return whole


# Whose share a bone's goes to when a point holds on to too many: the one that moves most like it.
_LIKE = {"pelvis": "spine5", "spine5": "pelvis", "spine4": "spine5", "spine3": "spine4", "spine2": "spine1", "spine1": "spine2", "neck1": "spine1", "neck2": "neck1", "head": "neck2",
         "clavicle": "spine1", "arm1": "arm2", "arm2": "arm1", "fore1": "fore2", "fore2": "fore1", "hand": "fore2", "thigh1": "thigh2", "thigh2": "thigh1", "shin1": "shin2", "shin2": "shin1", "foot": "shin2", "toe": "foot"}


def four(w):
    """Each point on four bones at most: the least of the rest goes to the bone that moves most like it."""
    w = w.copy()
    for s in "LR":  # half way between the collar bone and the arm, as the poser turns it
        half = w[:, BONES.index(f"shoulder.{s}")] / 2
        w[:, BONES.index(f"clavicle.{s}")] += half
        w[:, BONES.index(f"arm1.{s}")] += half
        w[:, BONES.index(f"shoulder.{s}")] = 0
    like = {}
    for k, b in enumerate(BONES):
        base, _, side = b.partition(".")
        to = _LIKE.get(base)
        like[k] = None if to is None else BONES.index(to if to in BONES else f"{to}.{side}")
    w[w < 0.004] = 0
    for i in np.where((w > 0).sum(axis=1) > 4)[0]:
        while (w[i] > 0).sum() > 4:
            k = min(np.where(w[i] > 0)[0], key=lambda k: w[i, k])
            to = like[k]
            share, w[i, k] = w[i, k], 0
            if to is not None and w[i, to] > 0:
                w[i, to] += share
            else:
                w[i] += w[i] / w[i].sum() * share
    return w / np.maximum(w.sum(axis=1, keepdims=True), 1e-9)


HEADS = {"pelvis": "root", "spine5": "spine05", "spine4": "spine04", "spine3": "spine03", "spine2": "spine02", "spine1": "spine01", "neck1": "neck01", "neck2": "neck02", "head": "head",
         "clavicle": "clavicle", "shoulder": "shoulder01", "arm1": "upperarm01", "arm2": "upperarm02", "fore1": "lowerarm01", "fore2": "lowerarm02", "hand": "wrist", "fist": "wrist", "thigh1": "upperleg01", "thigh2": "upperleg02", "shin1": "lowerleg01", "shin2": "lowerleg02", "foot": "foot", "toe": "toe1-1"}


HANDLE = 0.018  # half the thickness of a bat's handle in its rubber grip, metres
PALM = 0.014  # from the middle of the hand to its palm
# A handle is not held square: it lies across the hand from the root of the first finger to the heel of
# the palm. How far from square, radians (src/engine/hold.ts lays it a little more or less).
LIE = np.radians(18)


def rest_joints(body, v, shoes):
    """Where each bone starts, standing at rest, and the few points a pose is matched to: the middle of the
    handle in each fist and a point down it, the heel and the toe on the ground."""
    out = {}
    for b in BONES[:-1]:
        base, _, side = b.partition(".")
        out[b] = body.joint(v, f"{HEADS[base]}{'.' + side if side else ''}____head")
    for s in "LR":
        toes = [body.joint(v, f"toe{k}-1.{s}____head") for k in range(1, 6)]
        out[f"toe.{s}"] = np.mean(toes, axis=0)
        index, little = body.joint(v, f"finger2-1.{s}____head"), body.joint(v, f"finger5-1.{s}____head")
        wrist, knuckles = out[f"hand.{s}"], (index + little) / 2
        unit = lambda a: a / np.linalg.norm(a)
        reach, thumb = unit(knuckles - wrist), unit(index - little)
        palm = unit(np.cross(reach, thumb) if s == "L" else np.cross(thumb, reach))
        out[f"grip.{s}"] = wrist + (knuckles - wrist) * 0.93 + palm * (PALM + HANDLE) * 10
        lie = unit(thumb - reach * np.dot(thumb, reach))
        out[f"gripEnd.{s}"] = out[f"grip.{s}"] + unit(lie * np.cos(LIE) + reach * np.sin(LIE))
        # The hand's own directions: along it to the knuckles, and out of its palm.
        out[f"knuckles.{s}"], out[f"palm.{s}"] = knuckles, wrist + palm
        foot = shoes[(shoes[:, 0] > 0) == (s == "L")]
        ankle, ball = out[f"foot.{s}"], out[f"toe.{s}"]
        way = unit((ball - ankle) * [1, 0, 1])
        ahead = (foot - ankle) @ way
        out[f"heel.{s}"] = ankle * [1, 0, 1] + way * (ahead.min() + 0.18) + [0, shoes[:, 1].min(), 0]
        out[f"toeTip.{s}"] = ankle * [1, 0, 1] + way * (ahead.max() - 0.3) + [0, shoes[:, 1].min(), 0]
        out[f"eye.{s}"] = body.joint(v, f"eye.{s}____head")
    skin = v[:BODY]
    head = np.where(np.linalg.norm(skin - out["head"], axis=1) < 2.2)[0]
    out["nose"] = skin[head[np.argmax(skin[head, 2])]]
    return out


def wardrobe(assets):
    return {"whites": Worn(assets, "outfit_male_casualsuit06"), "shoes": Worn(assets, "shoes_shoes05"), "eyes": Worn(assets, "eyes_low-poly"), "brows": Worn(assets, "eyebrows_eyebrow008")}
