"use client";
// The mannequin, drawn in 3D (three.js): under the joint dots of the shot-model editor (PoseCanvas,
// the same camera, so a dot sits on its joint), and playing a real batter's movement on the home
// page (components/home/motion-figure.tsx). Solid, softly lit parts (lib/mannequin.ts) in a warm
// neutral; the parts a picked handle moves in the accent. Each part is made once and only moved
// after, so a movement plays without rebuilding anything. Drawn on demand: nothing is drawn unless
// asked, so nothing runs off-screen, when idle or under reduced motion. If WebGL can't start, the
// caller is told (`onFail`) and shows something else.

import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { Handle, Pose, V3 } from "@/engine/pose-model";
import { mannequinParts, partsMovedBy, type Part, type Ring, type Tone } from "@/lib/mannequin";

export interface Camera {
  /** viewBox width and height, the scale (viewBox units per body height) and the ground's y. */
  W: number;
  H: number;
  scale: number;
  groundY: number;
  right: V3;
  up: V3;
  toward: V3;
  /** The point (forward, across) kept in the middle of the picture. */
  centre: readonly [number, number];
  /** -1 for a left-hander: the picture is seen from their own off side (nothing is mirrored in the pose). */
  flip: number;
}

const v = (p: V3) => new THREE.Vector3(p[0], p[1], p[2]);

/**
 * A bat's blade at unit size (2 wide, 1 long from its shoulders to its toe, 2 deep): the shoulders
 * widening from the handle, a hitting face hardly bowed (+z), thin edges, and a spine behind that
 * swells toward the middle of the bat, so which way the face looks can be seen from any side.
 */
function bladeGeometry(): THREE.BufferGeometry {
  // Along the blade: how wide it is, and how far the spine stands out behind.
  const along = [[0, 0.42, 0.45], [0.035, 0.72, 0.5], [0.075, 0.94, 0.55], [0.12, 1, 0.6], [0.4, 1, 0.82], [0.62, 1, 1], [0.8, 1, 0.92], [0.95, 0.99, 0.6], [0.985, 0.93, 0.5], [1, 0.78, 0.42]] as const;
  const slice = (w: number, back: number) => [[-w, 0.42], [-w * 0.5, 0.56], [0, 0.6], [w * 0.5, 0.56], [w, 0.42], [w, -0.12], [w * 0.55, -back * 0.55], [w * 0.16, -back], [-w * 0.16, -back], [-w * 0.55, -back * 0.55], [-w, -0.12]] as const;
  const corners: THREE.Vector3[][] = along.map(([t, w, back]) => slice(w, back).map(([x, z]) => new THREE.Vector3(x, t - 0.5, z)));
  const at: number[] = [];
  const tri = (...q: THREE.Vector3[]) => q.forEach((c) => at.push(c.x, c.y, c.z));
  for (let i = 0; i + 1 < corners.length; i++)
    for (let k = 0; k < corners[i]!.length; k++) {
      const n = (k + 1) % corners[i]!.length;
      const [a, b, c, d] = [corners[i]![k]!, corners[i]![n]!, corners[i + 1]![n]!, corners[i + 1]![k]!];
      tri(a, b, c);
      tri(a, c, d);
    }
  for (const end of [corners[0]!, corners[corners.length - 1]!]) for (let k = 1; k + 1 < end.length; k++) tri(end[0]!, end[k]!, end[k + 1]!);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals(); // flat facets: a blade has edges
  return g;
}

const ROUND = 32;
const STEPS = 6; // skin rows between two slices
/** A loft's skin: rows of points round each slice, placed by `placeLoft` whenever the pose changes. */
function loftGeometry(slices: number): THREE.BufferGeometry {
  const rows = slices * STEPS + 1;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(rows * ROUND * 3), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(rows * ROUND * 3), 3));
  const index: number[] = [];
  for (let i = 0; i + 1 < rows; i++)
    for (let k = 0; k < ROUND; k++) {
      const [a, b] = [i * ROUND + k, i * ROUND + ((k + 1) % ROUND)];
      index.push(a, b, a + ROUND, b, b + ROUND, a + ROUND);
    }
  g.setIndex(index);
  return g;
}
// Round a slice, a little squarer than an oval, as a rib cage is: how far along its width and its
// depth each point sits, and which way the skin runs there.
const bow = (x: number) => Math.sign(x) * Math.abs(x) ** 0.85;
const AROUND = Array.from({ length: ROUND }, (_, k) => {
  const a = ((k + 0.5) / ROUND) * Math.PI * 2;
  return [bow(Math.cos(a)), bow(Math.sin(a)), bow(Math.cos(a + 0.05)) - bow(Math.cos(a - 0.05)), bow(Math.sin(a + 0.05)) - bow(Math.sin(a - 0.05))] as const;
});
function placeLoft(m: THREE.Mesh, rings: Ring[], [from, to]: readonly [number, number]) {
  const last = rings.length - 1;
  const pos = (m.geometry.getAttribute("position") as THREE.BufferAttribute).array as Float32Array;
  const nor = (m.geometry.getAttribute("normal") as THREE.BufferAttribute).array as Float32Array;
  // One row: the slice there (its middle, width and depth) and how it changes along the part,
  // smooth between the slices given (Catmull-Rom).
  const row = new Float64Array(18);
  for (let i = 0; i <= (to - from) * STEPS; i++) {
    const u = from + i / STEPS;
    const k = Math.min(last - 1, Math.floor(u));
    const t = u - k;
    const w = [(-t + 2 * t * t - t ** 3) / 2, (2 - 5 * t * t + 3 * t ** 3) / 2, (t + 4 * t * t - 3 * t ** 3) / 2, (t ** 3 - t * t) / 2];
    const dw = [(-1 + 4 * t - 3 * t * t) / 2, (-10 * t + 9 * t * t) / 2, (1 + 8 * t - 9 * t * t) / 2, (3 * t * t - 2 * t) / 2];
    row.fill(0);
    for (let n = 0; n < 4; n++) {
      const r = rings[Math.min(last, Math.max(0, k - 1 + n))]!;
      for (let x = 0; x < 3; x++) {
        row[x]! += w[n]! * r.c[x]!;
        row[3 + x]! += w[n]! * r.w[x]!;
        row[6 + x]! += w[n]! * r.d[x]!;
        row[9 + x]! += dw[n]! * r.c[x]!;
        row[12 + x]! += dw[n]! * r.w[x]!;
        row[15 + x]! += dw[n]! * r.d[x]!;
      }
    }
    for (let j = 0; j < ROUND; j++) {
      const [cw, cd, dcw, dcd] = AROUND[j]!;
      const at = (i * ROUND + j) * 3;
      const [ax, ay, az] = [0, 1, 2].map((x) => row[3 + x]! * dcw + row[6 + x]! * dcd) as [number, number, number];
      const [bx, by, bz] = [0, 1, 2].map((x) => row[9 + x]! + row[12 + x]! * cw + row[15 + x]! * cd) as [number, number, number];
      let [nx, ny, nz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
      const [ox, oy, oz] = [0, 1, 2].map((x) => row[3 + x]! * cw + row[6 + x]! * cd) as [number, number, number];
      const size = (Math.hypot(nx, ny, nz) || 1) * (nx * ox + ny * oy + nz * oz < 0 ? -1 : 1);
      [nx, ny, nz] = [nx / size, ny / size, nz / size];
      pos[at] = row[0]! + ox;
      pos[at + 1] = row[1]! + oy;
      pos[at + 2] = row[2]! + oz;
      nor[at] = nx;
      nor[at + 1] = ny;
      nor[at + 2] = nz;
    }
  }
  m.geometry.getAttribute("position").needsUpdate = true;
  m.geometry.getAttribute("normal").needsUpdate = true;
}

/** A part's mesh, made once at unit size: a limb a unit-tall tapered cylinder, a box a unit cube, the rest unit spheres. */
function makeMesh(part: Part, material: THREE.Material): THREE.Mesh {
  if (part.kind === "limb") return new THREE.Mesh(new THREE.CylinderGeometry(part.r2, part.r, 1, 20, 1), material);
  if (part.kind === "blade") return new THREE.Mesh(bladeGeometry(), material);
  if (part.kind === "loft") {
    const m = new THREE.Mesh(loftGeometry(part.span![1] - part.span![0]), material);
    m.frustumCulled = false; // its points move, its bounds are never read again
    return m;
  }
  if (part.kind === "box") return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  return new THREE.Mesh(new THREE.SphereGeometry(1, part.kind === "ball" ? 20 : 24, part.kind === "ball" ? 14 : 18), material);
}

/** Moves and sizes a part's mesh to sit between its two points. */
function placeMesh(m: THREE.Mesh, part: Part) {
  if (part.kind === "loft") return placeLoft(m, part.rings!, part.span!);
  const a = v(part.a);
  const b = v(part.b);
  const axis = b.clone().sub(a);
  const length = axis.length();
  const y = length > 1e-9 ? axis.clone().normalize() : new THREE.Vector3(0, 1, 0);
  let x = part.across ? v(part.across) : new THREE.Vector3(1, 0, 0);
  x = x.sub(y.clone().multiplyScalar(x.dot(y)));
  if (x.lengthSq() < 1e-9) x = Math.abs(y.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  if (part.kind === "ball") {
    m.position.copy(a);
    m.scale.setScalar(part.r);
  } else if (part.kind === "limb") {
    m.position.copy(a.clone().add(b).multiplyScalar(0.5));
    m.scale.set(1, Math.max(length, 1e-4), 1);
  } else if (part.kind === "blade") {
    m.position.copy(a.clone().add(b).multiplyScalar(0.5));
    m.scale.set(part.r, Math.max(length, 1e-4), part.depth ?? part.r);
  } else if (part.kind === "box") {
    m.position.copy(a.clone().add(b).multiplyScalar(0.5));
    m.scale.set(part.r * 2, Math.max(length, 1e-4), (part.depth ?? part.r) * 2);
  } else {
    m.position.copy(a.clone().add(b).multiplyScalar(0.5));
    m.scale.set(part.r, Math.max(length / 2, part.r), part.depth ?? part.r);
  }
}

/** A mannequin scene on a canvas: draw it for a pose, a camera and a pick, as often as asked. */
export interface MannequinScene {
  draw: (pose: Pose, camera: Camera, selected?: Handle | null) => void;
  dispose: () => void;
}

export function createMannequinScene(el: HTMLElement): MannequinScene | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.style.display = "block";
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6e8, 0x3a3630, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(-1.5, 3, 2.5);
  scene.add(key);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);
  const light = document.documentElement.dataset.theme === "light";
  const mat = (color: number, roughness = 0.62, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
  // A batter's kit: cream whites, white pads, gloves and shoes, a navy helmet with a steel grille,
  // a willow blade on a dark rubber grip. A little deeper in daylight so it stands off the page.
  const materials: Record<Tone | "picked", THREE.MeshStandardMaterial> = {
    kit: mat(light ? 0xd5ccb8 : 0xe9e2d2, 0.75),
    skin: mat(0x8d6248, 0.6),
    helmet: mat(0x1d2633, 0.35, 0.1),
    grille: mat(0x9aa1a8, 0.3, 0.6),
    pad: mat(light ? 0xe6e1d6 : 0xf6f3ec, 0.55),
    glove: mat(light ? 0xe2ddd2 : 0xf2eee5, 0.55),
    shoe: mat(light ? 0xe4e0d8 : 0xf3f0ea, 0.5),
    sole: mat(0x26282b, 0.7),
    willow: mat(light ? 0xd8bf8a : 0xe7d1a2, 0.55),
    // Dark, but lighter than the page behind it, so the handle joins the hands to the blade.
    grip: mat(light ? 0x3a3f46 : 0x6b727b, 0.8),
    picked: mat(light ? 0xb54700 : 0xff6a00, 0.5),
  };
  const meshes = new Map<string, THREE.Mesh>();

  const draw = (pose: Pose, camera: Camera, selected: Handle | null = null) => {
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = `${w}px`;
    renderer.domElement.style.height = `${h}px`;
    // An SVG drawn over it keeps its aspect and centres it (preserveAspectRatio "meet"): match that.
    const s = Math.min(w / camera.W, h / camera.H);
    const halfW = w / s / 2 / camera.scale;
    const halfH = h / s / 2 / camera.scale;
    cam.left = -halfW * camera.flip;
    cam.right = halfW * camera.flip;
    cam.top = halfH;
    cam.bottom = -halfH;
    cam.updateProjectionMatrix();
    const lift = (camera.groundY - camera.H / 2) / camera.scale;
    const middle = v([camera.centre[0], 0, camera.centre[1]]).add(v(camera.up).multiplyScalar(lift));
    cam.up.copy(v(camera.up));
    cam.position.copy(middle.clone().add(v(camera.toward).multiplyScalar(5)));
    cam.lookAt(middle);

    const parts = mannequinParts(pose);
    const on = partsMovedBy(parts, selected);
    const seen = new Set<string>();
    for (const part of parts) {
      seen.add(part.key);
      const material = on.has(part.key) ? materials.picked : materials[part.tone];
      let m = meshes.get(part.key);
      if (!m) {
        m = makeMesh(part, material);
        meshes.set(part.key, m);
        scene.add(m);
      }
      m.material = material;
      m.visible = true;
      placeMesh(m, part);
    }
    for (const [k, m] of meshes) if (!seen.has(k)) m.visible = false;
    renderer.render(scene, cam);
  };

  const dispose = () => {
    for (const m of meshes.values()) m.geometry.dispose();
    for (const m of Object.values(materials)) m.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
  return { draw, dispose };
}

/** The mannequin under the editor's joint dots: redrawn when the pose, the view, the pick or the size changes. */
export function MannequinView({ pose, camera, selected, onFail }: { pose: Pose; camera: Camera; selected: Handle | null; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<MannequinScene | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const s = createMannequinScene(box.current);
    if (!s) return onFail();
    scene.current = s;
    return () => {
      s.dispose();
      scene.current = null;
    };
  }, [onFail]);

  useEffect(() => {
    const el = box.current;
    if (!el || !scene.current) return;
    const draw = () => scene.current?.draw(pose, camera, selected);
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pose, camera, selected]);

  return <div ref={box} className="pointer-events-none absolute inset-0" aria-hidden />;
}
