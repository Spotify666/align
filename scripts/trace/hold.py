"""How the batter really held the bat, worked out from the tracing of the owner's side-on clip.

    python scripts/trace/hold.py [sheet.svg]

The pose model gives one point per wrist and guesses depth, so a bat put "at the wrists" sat a
hand's length out of the hands, never turned its face, and passed through the body (2026-12-22, the
owner: "hands, wrist along with bat dynamics still seem off"). The tracing of the same clip
(public/art/front-foot-defence.json) holds more: the bat's two edges, its toe, how wide the blade
looks (so how far its face is turned) and the outlines of both hands, frame by frame. This reads
those, then solves every frame together for the one hold that explains them:

  - both arms one length, in every frame; the hands a hand's length from the wrists;
  - each hand fixed on the handle: it can't slide or spin round it, so when the bat turns the
    wrists and forearms turn with it;
  - wrists inside a batter's range (the top one nearly straight, as the owner approved);
  - the blade in front of the arms, body and legs wherever the clip shows it in front;
  - smooth in time.

In: public/art/motion-ffd-side.json (joints), public/art/front-foot-defence.json (the tracing).
Out: public/art/motion-ffd-hold.json (every joint and the bat, in standing body heights), read by
scripts/motion/takes.ts, scripts/trace/hands.mjs and scripts/pose-starters.mjs. Seen: where the arms, hands and bat are in the picture. Worked out, not
seen: depth, and which way the face turns between the two ends of the swing.
Needs numpy, scipy, opencv-python-headless. About half a minute on four cores; quicker with
OMP_NUM_THREADS=1 and OPENBLAS_NUM_THREADS=1, as it tries six starts side by side.
"""
import json
import multiprocessing
import os
import sys

import cv2
import numpy as np
from scipy.optimize import least_squares
from scipy.sparse import lil_matrix

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
art = lambda f: os.path.join(ROOT, "public", "art", f)
TRACE = json.load(open(art("front-foot-defence.json")))
MOTION = {f["frame"]: f for f in json.load(open(art("motion-ffd-side.json")))["frames"]}

# The tracing's pixels for a joint of the motion file: same clip, same frames (fitted to the four
# joints both files carry: 0.3% of the batter's height apart in the median).
S, TX, TY = 596.7, 512.6, 695.3
# The motion file's "body height" is the crouched batter's in the picture; standing (legs, trunk,
# neck and head end to end) this batter is 1.10 of them.
K = 1.10
to_px = lambda v: np.array([S * K * v[0] + TX, -S * K * v[1] + TY])
to_bh = lambda q: np.array([(q[0] - TX) / S / K, (TY - q[1]) / S / K])

# The rig's own bat and hands (src/engine/rig.ts: BAT, GRIP), body heights. The blade's edge is what
# the tracing's outline shows of its depth.
TOE, TOP, BOTTOM, HAND, WIDTH, EDGE = 0.43, 0.03, 0.035, 0.05, 0.062, 0.030
CONTACT = 57  # the bat's most upright frame; after it the blade gives back along the pad

# ---------- What the tracing shows ----------


def contours(path):
    out = []
    for part in path.split("M")[1:]:
        start, rest = part.rstrip("z").split("l")
        p = np.array(list(map(int, start.split())))
        steps = np.array(list(map(int, rest.split()))).reshape(-1, 2)
        out.append(np.vstack([p, p + np.cumsum(steps, 0)]).astype(np.int32))
    return out


def ink(cf):
    w, h = TRACE["size"]
    m = np.zeros((h, w), np.uint8)
    cv2.fillPoly(m, [c.reshape(-1, 1, 2) for c in contours(TRACE["paths"][cf - TRACE["first"]])], 255)
    return m


def rough_bat(cf):
    """The bat's own closed outline: the long thin one by the hands, along the way the bat pointed."""
    f = MOTION[cf]
    wrists = (to_px(np.array(f["pose"]["front_wrist"]) / K) + to_px(np.array(f["pose"]["back_wrist"]) / K)) / 2
    way = np.array([f["bat"][0], -f["bat"][1]])
    best = None
    for c in contours(TRACE["paths"][cf - TRACE["first"]]):
        area = cv2.contourArea(c)
        if area < 1500:
            continue
        (cx, cy), (w, h), ang = cv2.minAreaRect(c)
        long, thin = max(w, h), min(w, h)
        if long < 110 or long / thin < 2.2 or thin > 70 or area / (long * thin) < 0.6 or np.hypot(cx - wrists[0], cy - wrists[1]) > 300:
            continue
        box = cv2.boxPoints(((cx, cy), (w, h), ang))
        ax = max((box[1] - box[0], box[2] - box[1]), key=lambda v: np.hypot(*v))
        ax = ax / np.hypot(*ax)
        ax = -ax if ax @ way < 0 else ax
        if ax @ way < np.cos(np.radians(20)) or (best and area < best[0]):
            continue
        pts = c.reshape(-1, 2).astype(float)
        best = (area, ax, np.array([cx, cy]), wrists + ax * ((pts - wrists) @ ax).max())
    return best and best[1:]


def measure_bat(cf, m):
    """The blade's centre line, its toe and how wide it looks, from its two long edges."""
    got = rough_bat(cf)
    if not got:
        return None
    ax, centre, toe0 = got
    toe, width = toe0.copy(), None
    h, w = m.shape
    inked = lambda q: not (0 <= int(round(q[0])) < w and 0 <= int(round(q[1])) < h) or m[int(round(q[1])), int(round(q[0]))] > 100
    for turn in range(3):
        n = np.array([-ax[1], ax[0]])
        mids, widths = [], []
        for back in range(18, 150, 4):
            q = toe - ax * back
            q = centre + ax * ((q - centre) @ ax) if turn == 0 else q
            lo = next((o for o in np.arange(9, 40, 0.5) if inked(q - n * o)), None)
            hi = next((o for o in np.arange(9, 40, 0.5) if inked(q + n * o)), None)
            if lo is not None and hi is not None:
                mids.append(q + n * (hi - lo) / 2)
                widths.append(hi + lo)
        if len(mids) < 8:
            break
        mids, widths = np.array(mids), np.array(widths)
        keep = np.abs(widths - np.median(widths)) < 7
        if keep.sum() < 6:
            break
        width = float(np.median(widths[keep]))
        q = mids[keep]
        for _ in range(2):
            c = q.mean(0)
            a = np.linalg.svd(q - c)[2][0]
            a = a * np.sign(a @ ax)
            q = q[np.abs((q - c) @ np.array([-a[1], a[0]])) < 3]
        ax, toe = a, c + a * ((toe0 - c) @ a)
    if width is None:
        return None
    end = next((f for f in np.arange(-27.5, 40, 0.5) if inked(toe + ax * f)), 0)
    return {"ax": ax, "toe": toe + ax * end, "width": width}


def find_hands(cf, m, bat):
    """How far up from the toe each hand's outline sits along the bat, body heights."""
    ax, toe = bat["ax"], bat["toe"]
    n = np.array([-ax[1], ax[0]])
    count, _, stats, centres = cv2.connectedComponentsWithStats((m < 100).astype(np.uint8), 4)
    wrist = {s: to_px(np.array(MOTION[cf]["pose"][f"{s}_wrist"]) / K) for s in ("front", "back")}
    found = {"front": [], "back": []}
    for i in range(1, count):
        area, q = stats[i, 4], centres[i]
        up, off = (toe - q) @ ax / S, (q - toe) @ n
        if not 90 < area < 2300 or not 0.27 <= up <= 0.60 or abs(off) > 42 or area / (stats[i, 2] * stats[i, 3]) < 0.28:
            continue
        s = min(wrist, key=lambda s: np.hypot(*(q - wrist[s])))
        if np.hypot(*(q - wrist[s])) <= 48:
            found[s].append((area, up, off))
    out = {}
    for s, (smallest, largest, far) in {"front": (0, 1500, 13), "back": (250, 1e9, 20)}.items():
        v = np.array(found[s]).reshape(-1, 3)
        area = v[:, 0].sum()
        # A shape merged with the kit, or one well off the handle, isn't a hand on it.
        if smallest < area < largest and abs((v[:, 0] * v[:, 2]).sum() / area) <= far:
            out[s] = float((v[:, 0] * v[:, 1]).sum() / area / K)
    return out


# ---------- One hold through the whole stroke ----------

FRAMES = sorted(MOTION)
N = len(FRAMES)
AT = {f: i for i, f in enumerate(FRAMES)}
fr = np.array(FRAMES)
ARM = ["front_shoulder", "front_elbow", "front_wrist", "back_shoulder", "back_elbow", "back_wrist"]
LEGS = ["front_hip", "front_knee", "front_ankle", "back_hip", "back_knee", "back_ankle"]
ALL = list(MOTION[FRAMES[0]]["pose"])
JOINTS = {j: np.array([MOTION[f]["pose"][j] for f in FRAMES]) / K for j in ALL}
# The pose model's depth is a guess that wanders (a foot standing still moved a foot's length toward the
# camera and back): only its slow part is kept.
gap = np.arange(N)[:, None] - np.arange(N)[None]
slow = np.exp(-0.5 * (gap / 5.0) ** 2)
slow /= slow.sum(1, keepdims=True)
for j in ALL:
    JOINTS[j][:, 2] = slow @ JOINTS[j][:, 2]
seen = lambda names: np.stack([JOINTS[j] for j in names], 1)
X, LEG = seen(ARM), seen(LEGS)

toe, line = np.full((N, 2), np.nan), np.full((N, 2), np.nan)
angle, width, up_top, up_bottom = (np.full(N, np.nan) for _ in range(4))
for cf in range(TRACE["first"], TRACE["first"] + len(TRACE["paths"])):
    if cf not in AT:
        continue
    m = ink(cf)
    b = measure_bat(cf, m)
    if not b:
        continue
    i = AT[cf]
    toe[i], line[i] = to_bh(b["toe"]), to_bh(b["toe"] - b["ax"] * 170)
    angle[i], width[i] = np.arctan2(-b["ax"][1], b["ax"][0]), b["width"] / S / K
    h = find_hands(cf, m, b)
    up_top[i], up_bottom[i] = h.get("front", np.nan), h.get("back", np.nan)


def steady(q):
    o = q.copy()
    for i in range(N):
        w = q[max(0, i - 2) : i + 3]
        w = w[~np.isnan(w)]
        o[i] = np.median(w) if len(w) > 1 else np.nan
    return o


up_top, up_bottom = steady(up_top), steady(up_bottom)
# The tracing starts a few frames after the joints do (the batter still in the stance): there the bat
# is held as in the tracing's first frame, moving with the hands.
first = int(np.where(~np.isnan(angle))[0][0])
hands = (X[:, 2, :2] + X[:, 5, :2]) / 2
for i in range(first):
    toe[i], line[i] = toe[first] + hands[i] - hands[first], line[first] + hands[i] - hands[first]
    angle[i], width[i], up_top[i], up_bottom[i] = angle[first], width[first], up_top[first], up_bottom[first]
angle = np.unwrap(angle)
# The ink line's own width taken off the blade's.
width = np.clip(width - 0.010, 0, WIDTH)
# How far the bat points out of the picture, from how short the toe-to-hands distance looks. Which
# way (toward the camera or away) one camera can't say: toward it all through explains the arms best
# (the solve's total error 10 to 15% lower than the other ways tried) and keeps the blade in front of the body, as the clip shows.
short = np.nanmean(np.stack([up_top / (TOE + TOP), up_bottom / (TOE - BOTTOM)]), 0)
ok = ~np.isnan(short)
short = np.interp(np.arange(N), np.where(ok)[0], short[ok])
tilt = np.arccos(np.clip(short, 0.5, 0.995))
tilt = np.convolve(np.pad(tilt, 2, mode="edge"), np.ones(5) / 5, "valid")
tilt *= np.interp(fr, [FRAMES[0], CONTACT - 3, CONTACT + 1, FRAMES[-1]], [1, 1, 0.7, 0.7])

BROAD = np.median(np.linalg.norm(X[:, 0] - X[:, 3], axis=1))
LONG = np.median(np.linalg.norm((X[:, 0] + X[:, 3] - LEG[:, 0] - LEG[:, 3]) / 2, axis=1))
# What a batter's wrist and forearm can do (degrees). The top wrist nearly straight, as the owner
# approved; the bottom wrist bends back behind the handle, never forward; a forearm turns about 85
# either way (AAOS: pronation 80, supination 80).
TOP_WRIST = ((-5, 5), (-5, 5))
BOTTOM_WRIST = ((0, 65), (-30, 20))
TURN = (-80, 85)
TURN_EASE = 120
square_to = lambda a, axis: a - (a * axis).sum(1)[:, None] * axis
V = 24  # a frame's unknowns: six arm joints, the handle point, the bat's angle, tilt and face
unit = lambda a: a / np.linalg.norm(a, axis=-1, keepdims=True)
deg = np.radians


def unpack(v):
    q = v[: N * V].reshape(N, V)
    return q[:, :18].reshape(N, 6, 3), q[:, 18:21], q[:, 21], q[:, 22], q[:, 23]


def bat_frame(a, t, face):
    """The bat's direction and its hitting face: `face` 0 looks at the camera, 90 along the swing."""
    d = np.stack([np.cos(a) * np.cos(t), np.sin(a) * np.cos(t), np.sin(t)], 1)
    swing = np.stack([-np.sin(a), np.cos(a), np.zeros_like(a)], 1)
    camera = np.cross(swing, d)
    camera = np.where(camera[:, 2:3] < 0, -camera, camera)
    return d, np.cos(face)[:, None] * camera + np.sin(face)[:, None] * swing


def residuals(v):
    A, P, a, t, face = unpack(v)
    hold_top, hold_bottom, upper, fore, broad, trunk_long = v[-6:]
    d, n = bat_frame(a, t, face)
    across = np.cross(d, n)
    r = []
    add = lambda x, sigma: r.append((x / sigma).ravel())
    within = lambda x, lim, sigma: add(np.maximum(0, x - deg(lim[1])) + np.maximum(0, deg(lim[0]) - x), deg(sigma))
    # The arms where the clip shows them (depth is the pose model's guess: a weak pull), one length each.
    add(A[:, [1, 4], :2] - X[:, [1, 4], :2], 0.010)
    add(A[:, [2, 5], :2] - X[:, [2, 5], :2], 0.012)
    add(A[:, [0, 3], :2] - X[:, [0, 3], :2], 0.006)
    add(A[:, [0, 3], 2] - X[:, [0, 3], 2], 0.06)
    add(A[:, [1, 2, 4, 5], 2] - X[:, [1, 2, 4, 5], 2], 0.20)
    for i, j, l in ((0, 1, upper), (1, 2, fore), (3, 4, upper), (4, 5, fore)):
        add(np.linalg.norm(A[:, j] - A[:, i], axis=1) - l, 0.0015)
    # The shoulders as far apart, and as far above the hips, in every frame: the rig's one chest.
    chest, hips = (A[:, 0] + A[:, 3]) / 2, (LEG[:, 0] + LEG[:, 3]) / 2
    add(np.linalg.norm(A[:, 0] - A[:, 3], axis=1) - broad, 0.0015)
    add(np.linalg.norm(chest - hips, axis=1) - trunk_long, 0.0015)
    # The bat on its traced centre line, its toe on the traced toe, the hands where their outlines are.
    along, square = np.stack([np.cos(angle), np.sin(angle)], 1), np.stack([-np.sin(angle), np.cos(angle)], 1)
    end = P + d * TOE
    add(((end[:, :2] - toe) * square).sum(1), 0.004)
    add(((end[:, :2] - toe) * along).sum(1), 0.02)
    add(((P[:, :2] - line) * square).sum(1), 0.004)
    add(t - tilt, 0.12)
    for g, up, sigma in ((-TOP, up_top, 0.014), (BOTTOM, up_bottom, 0.020)):
        e = ((toe - (P + d * g)[:, :2]) * along).sum(1) - up
        add(np.where(np.isnan(e), 0, e), sigma)
    # The face: as turned as the blade looks narrow (loosely in the quickest of the downswing, where it
    # blurs), and square to the bowler from contact on.
    looks = WIDTH * np.abs(np.cos(face)) + EDGE * np.abs(np.sin(face))
    add(looks - width, np.where((fr >= CONTACT - 10) & (fr <= CONTACT - 5), 0.016, 0.006))
    add(np.maximum(0, face - deg(82)), 0.05)
    add(np.maximum(0, -deg(100) - face), 0.05)
    add((face - deg(70))[fr >= CONTACT], 0.10)
    # Each hand fixed on the bat (`hold`: how far round the handle its back is turned from the face),
    # its fingers crossing the handle, the wrist within its range.
    for g, wrist, elbow, hold, back, side in ((-TOP, 2, 1, hold_top, *TOP_WRIST), (BOTTOM, 5, 4, hold_bottom, *BOTTOM_WRIST)):
        f = P + d * g - A[:, wrist]
        add(np.linalg.norm(f, axis=1) - HAND, 0.0015)
        f = unit(f)
        flat = np.cos(hold) * n + np.sin(hold) * across  # out of the top hand's back, the bottom hand's palm
        add((f * flat).sum(1), 0.20)
        cross = (f * d).sum(1)
        add(np.maximum(0, 0.15 - (f * np.cross(flat, d)).sum(1)), 0.04)
        add(np.maximum(0, cross - np.cos(deg(38))), 0.03)
        add(np.maximum(0, np.cos(deg(120)) - cross), 0.03)
        # The wrist: how far the hand is bent back (toward its own back) and sideways (toward the thumb).
        arm = unit(A[:, wrist] - A[:, elbow])
        thumb = unit(d - cross[:, None] * f)  # both thumbs lie toward the blade
        palm = np.cross(thumb, f) if wrist == 5 else np.cross(f, thumb)
        within(np.arctan2((arm * palm).sum(1), (arm * f).sum(1)), back, 3)
        within(-np.arcsin(np.clip((arm * thumb).sum(1), -1, 1)), side, 3)
        # The forearm: how far it is turned from the elbow's own bend (0: the thumb on the side of the
        # upper arm). A forearm turns about 85 degrees either way and no further.
        bend = unit(square_to(A[:, elbow - 1] - A[:, elbow], arm))
        near = unit(square_to(thumb, arm))
        turned = np.arctan2((near * np.cross(arm, bend)).sum(1), (near * bend).sum(1))
        within(turned if wrist == 5 else -turned, TURN, 5)
        add(turned, deg(TURN_EASE))
    # What the clip shows in front stays in front: the blade before the arms, body and legs, the hands
    # and forearms before the body.
    span = np.linspace(0, 1, 6)[None, :, None]
    seg = lambda p, q: p[:, None] + (q - p)[:, None] * span
    blade = P[:, None] + d[:, None] * (TOE * np.linspace(0.27, 1, 7))[None, :, None]
    trunk = seg(hips, chest)

    def before(front, behind, gap, sigma, near):
        q = front[:, :, None] - behind[:, None]
        add(np.maximum(0, gap - q[..., 2]) * np.exp(-(q[..., :2] ** 2).sum(-1) / near**2), sigma)

    for part, gap in ((seg(A[:, 3], A[:, 4]), 0.055), (seg(A[:, 4], A[:, 5]), 0.045), (trunk, 0.10), (seg(LEG[:, 0], LEG[:, 1]), 0.07), (seg(LEG[:, 1], LEG[:, 2]), 0.065), (seg(LEG[:, 3], LEG[:, 4]), 0.07), (seg(LEG[:, 4], LEG[:, 5]), 0.065)):
        before(blade, part, gap, 0.012, 0.045)
    before(seg(A[:, 1], A[:, 2]), trunk, 0.095, 0.04, 0.07)
    before(seg(A[:, 4], A[:, 5]), trunk, 0.095, 0.04, 0.07)
    # Smooth in time.
    turn = lambda q: q[2:] - 2 * q[1:-1] + q[:-2]
    add(turn(A.reshape(N, -1)), 0.016)
    add(turn(P), 0.018)
    add(turn(a), 0.6)
    add(turn(t), 0.10)
    add(np.diff(t), 0.16)
    add(turn(face), 0.17)
    add(np.diff(face), 0.35)
    # The hold a batter is taught (each V down the back of the handle; the bottom palm toward the
    # bowler, which the picture hardly shows, so it is held to closer) and an adult's arms.
    add(np.array([hold_top - deg(12)]), 0.12)
    add(np.array([hold_bottom - deg(5)]), 0.04)
    add(np.array([upper - 0.172, fore - 0.150]), 0.006)
    add(np.array([broad - BROAD, trunk_long - LONG]), 0.01)
    return np.concatenate(r)


# Where the search begins, tried side by side; the one that explains the clip best is kept (the
# first way round the bat's face can turn is not always the right one): the face in the backlift and
# at the ball (radians), how far the hands stand out in front (body heights), and when the face turns.
STARTS = [(-1.2, 1.2, 0.0, 6, 2, 0.0), (-1.3, 1.0, 0.08, 5, 2, 0.0), (-1.2, 1.2, 0.0, 6, 2, -0.1), (-1.2, 1.2, 0.0, 6, 2, 0.1), (-1.3, 1.0, 0.08, 5, 2, -0.12), (-1.3, 1.0, 0.08, 5, 2, 0.12)]


def solve(start):
    face0, face1, out, before, after, elbow = start
    P = np.zeros((N, 3))
    P[:, :2] = toe - TOE * np.stack([np.cos(angle), np.sin(angle)], 1)
    P[:, 2] = X[:, [2, 5], 2].mean(1) + out
    A = X.copy()
    A[:, [2, 5], 2] += out + 0.03
    A[:, 4, 2] += elbow
    # The face open to the off side in the backlift, square at the ball.
    face = np.interp(fr, [FRAMES[0], CONTACT - before, CONTACT + after, FRAMES[-1]], [face0, face0, face1, face1])
    v0 = np.concatenate([np.concatenate([A.reshape(N, -1), P, angle[:, None], tilt[:, None], face[:, None]], 1).ravel(), [deg(12), deg(5), 0.172, 0.150, BROAD, LONG]])
    # Which residual reads which unknown: only frames next to each other are tied.
    probe = v0 + np.random.default_rng(1).normal(0, 0.01, v0.size)
    r0 = residuals(probe)
    ties = lil_matrix((r0.size, v0.size), dtype=int)
    for k in range(N * V):
        q = probe.copy()
        q[k] += 1e-4
        ties[np.where(residuals(q) != r0)[0], k] = 1
    ties[:, N * V :] = 1
    return least_squares(residuals, v0, jac_sparsity=ties, method="trf", x_scale="jac", max_nfev=300)


def sheet(path, A, P, d, n):
    """The solved arms and bat drawn over the tracing, for a look."""
    cell, cells = 340, ""
    pt = lambda q: "{:.1f},{:.1f}".format(*to_px(q))
    across = np.cross(d, n)
    show = [34, 38, 41, 43, 44, 46, 48, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 61]
    for k, cf in enumerate(show):
        i = AT[cf]
        g = f'<path d="{TRACE["paths"][cf - TRACE["first"]]}" fill="#000" fill-rule="evenodd"/>'
        near, far, w = P[i] + d[i] * (TOE - 0.32), P[i] + d[i] * TOE, across[i] * WIDTH / 2
        g += f'<polygon points="{pt(near - w)} {pt(near + w)} {pt(far + w)} {pt(far - w)}" fill="#0a04" stroke="#0a0" stroke-width="2"/><polyline points="{pt(P[i] - d[i] * 0.09)} {pt(near)}" stroke="#0a0" stroke-width="7"/>'
        for j, grip, colour in ((0, -TOP, "#e00"), (3, BOTTOM, "#06c")):
            g += f'<polyline points="{pt(A[i, j])} {pt(A[i, j + 1])} {pt(A[i, j + 2])} {pt(P[i] + d[i] * grip)}" fill="none" stroke="{colour}" stroke-width="4"/>'
        x, y = to_px(P[i]) - cell / 2
        cells += f'<svg x="{k % 6 * cell}" y="{k // 6 * cell}" width="{cell}" height="{cell}" viewBox="{x:.1f} {y:.1f} {cell} {cell}"><rect x="{x:.1f}" y="{y:.1f}" width="{cell}" height="{cell}" fill="#fff" stroke="#999"/>{g}<text x="{x + 8:.1f}" y="{y + 30:.1f}" font-size="28">{cf}</text></svg>'
    open(path, "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{6 * cell}" height="{3 * cell}" viewBox="0 0 {6 * cell} {3 * cell}">{cells}</svg>')


if __name__ == "__main__":
    with multiprocessing.get_context("fork").Pool(len(STARTS)) as pool:
        tries = pool.map(solve, STARTS)
    print("errors from each start:", [round(float(s.cost), 1) for s in tries])
    found = min(tries, key=lambda s: s.cost)
    A, P, a, t, face = unpack(found.x)
    d, n = bat_frame(a, t, face)
    r = lambda q: [round(float(x), 4) for x in q]
    out = {
        "schema": "aline.motion-hold/1",
        "note": "The joints of the owner's side-on front-foot defence, the arms and bat solved from its tracing (scripts/trace/hold.py). Standing body heights; depth and the face's turn are worked out, not seen.",
        "scale": K,
        "contact": CONTACT,
        "frames": [
            {
                "frame": f,
                "joints": {j: r(A[i, ARM.index(j)] if j in ARM else JOINTS[j][i]) for j in ALL},
                "handle": r(P[i]),
                "dir": r(d[i]),
                "face": r(n[i]),
                # What the tracing itself shows in this frame (body heights), to hold the figure to.
                "seen": None if f < TRACE["first"] else {"toe": r(toe[i]), "line": r(line[i]), "angle_deg": round(float(np.degrees(angle[i])), 2)},
            }
            for i, f in enumerate(FRAMES)
        ],
    }
    json.dump(out, open(art("motion-ffd-hold.json"), "w"), separators=(",", ":"))
    off = np.linalg.norm(A[:, :, :2] - X[:, :, :2], axis=2) * 175
    ends = np.linalg.norm((P + d * TOE)[:, :2] - toe, axis=1)[first:] * 175
    print(f"error {found.cost:.0f}; on a 175 cm batter, mean / worst cm from the clip in the picture:")
    for k, j in enumerate(ARM):
        print(f"  {j:15s} {off[:, k].mean():.1f} / {off[:, k].max():.1f}")
    print(f"  {'bat toe':15s} {ends.mean():.1f} / {ends.max():.1f}")
    print("  hands round the handle from the face (degrees), top and bottom:", np.degrees(found.x[-6:-4]).round())
    if len(sys.argv) > 1:
        sheet(sys.argv[1], A, P, d, n)
