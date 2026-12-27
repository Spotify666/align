// The batter, drawn in 3D: a real human body in cricket kit (public/art/batter, made by scripts/batter),
// posed from the joints of whatever shot he is asked to play (lib/batter-rig.ts), under the light of a
// studio, with his shadow on the ground. One batter for the whole app: a grown player, a teenager or a child,
// by the age group of whoever he is drawn for.
//
// Used under the shot-model editor's joints (batter-view.tsx), in the reports (report/batter-painter.ts), on
// the home page and in Shots in motion. Drawn on demand: nothing is drawn unless asked, so nothing runs
// off-screen, when idle or under reduced motion. Null where a device can't draw in 3D; the caller then shows
// something else.

import * as THREE from "three";
import type { Handle, Pose, V3 } from "@/engine/pose-model";
import type { AgeView } from "@/lib/age-view";
import { BATTER_FILES } from "@/lib/batter-files";
import { BONES, bonesMovedBy, poseBones, type Rest } from "@/lib/batter-rig";
import type { Camera } from "@/lib/motion/view";

// ---------- The file: a header in JSON, then the numbers and the pictures it points to.

interface MeshHead {
  points: number;
  corners: number;
  index: number;
  at: number;
  normal: number;
  /** How much light reaches each point, standing at rest. */
  light: number;
  /** Skin and cloth: a place in a picture, and up to four bones a point. */
  uv?: number;
  bone?: number;
  weight?: number;
  /** Kit: one bone a point (a glove's cuff goes part of the way with a second), and its own colour and shine (how rough, how much a metal). */
  one?: number;
  two?: number;
  mix?: number;
  colour?: number;
  shine?: number;
}
interface Head {
  bones: string[];
  tall: number;
  joints: Rest;
  meshes: Record<string, MeshHead>;
  pictures: Record<string, [number, number]>;
}
export interface BatterFile {
  head: Head;
  data: ArrayBuffer;
  start: number;
}

export const batterUrl = (who: AgeView) => `/art/batter/${BATTER_FILES[who]}`;

/** The file as it was before it was packed. */
export async function unpacked(raw: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(raw);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return raw; // a server that unpacked it on the way
  if (typeof DecompressionStream === "function") return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const { gunzipSync } = await import("three/examples/jsm/libs/fflate.module.js");
  const out = gunzipSync(b);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
}

export function readBatter(data: ArrayBuffer): BatterFile {
  const size = new DataView(data).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size))) as Head;
  if (head.bones.join() !== BONES.join()) throw new Error("The batter's bones are not the ones the poser moves");
  return { head, data, start: 4 + size };
}

const fetched = new Map<AgeView, Promise<BatterFile>>();
export function fetchBatter(who: AgeView): Promise<BatterFile> {
  let f = fetched.get(who);
  if (!f) {
    f = fetch(batterUrl(who))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`batter ${r.status}`))))
      .then(unpacked)
      .then(readBatter);
    fetched.set(who, f);
    f.catch(() => fetched.delete(who)); // asked for again next time
  }
  return f;
}

function geometryOf(f: BatterFile, name: string): THREE.BufferGeometry {
  const m = f.head.meshes[name]!;
  const g = new THREE.BufferGeometry();
  const from = <T>(Kind: new (b: ArrayBuffer, at: number, n: number) => T, at: number, n: number) => new Kind(f.data, f.start + at, n);
  g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(from(Int16Array, m.at, m.points * 3), (x) => x / 10000), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(from(Int8Array, m.normal, m.points * 3), 3, true));
  g.setAttribute("aLight", new THREE.BufferAttribute(from(Uint8Array, m.light, m.points), 1, true));
  if (m.uv !== undefined) {
    g.setAttribute("uv", new THREE.BufferAttribute(from(Uint16Array, m.uv, m.points * 2), 2, true));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(from(Uint8Array, m.bone!, m.points * 4), 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(from(Uint8Array, m.weight!, m.points * 4), 4, true));
  } else {
    const [bone, weight] = [new Uint8Array(m.points * 4), new Uint8Array(m.points * 4)];
    const [one, two, mix] = [from(Uint8Array, m.one!, m.points), from(Uint8Array, m.two!, m.points), from(Uint8Array, m.mix!, m.points)];
    for (let i = 0; i < m.points; i++) [bone[i * 4], bone[i * 4 + 1], weight[i * 4], weight[i * 4 + 1]] = [one[i]!, two[i]!, 255 - mix[i]!, mix[i]!];
    g.setAttribute("skinIndex", new THREE.BufferAttribute(bone, 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(weight, 4, true));
    // Colours are kept as a screen shows them and drawn as light adds up.
    g.setAttribute("color", new THREE.BufferAttribute(Float32Array.from(from(Uint8Array, m.colour!, m.points * 3), (x) => (x / 255) ** 2.2), 3));
    g.setAttribute("aShine", new THREE.BufferAttribute(from(Uint8Array, m.shine!, m.points * 2), 2, true));
  }
  g.setIndex(new THREE.BufferAttribute(from(Uint16Array, m.index, m.corners), 1));
  return g;
}

async function picture(f: BatterFile, name: string, colour: boolean): Promise<THREE.Texture> {
  const [at, size] = f.head.pictures[name]!;
  const blob = new Blob([new Uint8Array(f.data, f.start + at, size)], { type: "image/webp" });
  const t = await unpackedApart(blob).catch(() => throughAnImage(blob));
  t.flipY = false;
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** The picture unpacked away from the page, so the page never stops for it. */
const unpackedApart = async (blob: Blob): Promise<THREE.Texture> => new THREE.Texture(await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" }));
/** For a browser that can't. */
async function throughAnImage(blob: Blob): Promise<THREE.Texture> {
  const url = URL.createObjectURL(blob);
  try {
    return await new THREE.TextureLoader().loadAsync(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- What he is made of.

/** The parts a picked joint moves, tinted: shared by every material. */
interface Tint {
  uPicked: { value: Float32Array };
  uTint: { value: THREE.Color };
}

/** three's own material, reading the light that reaches each point, the kit's own shine, and the tint of a picked part. */
function material(options: THREE.MeshStandardMaterialParameters, tint: Tint, kit = false, skin = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(options);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, tint);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nattribute float aLight; varying float vLight; varying float vPicked; uniform float uPicked[${BONES.length}];${kit ? "\nattribute vec2 aShine; varying vec2 vShine;" : ""}`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\nvLight = aLight;${kit ? " vShine = aShine;" : ""}\nvPicked = uPicked[int(skinIndex.x)] * skinWeight.x + uPicked[int(skinIndex.y)] * skinWeight.y + uPicked[int(skinIndex.z)] * skinWeight.z + uPicked[int(skinIndex.w)] * skinWeight.w;`,
      );
    let f = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying float vLight; varying float vPicked; uniform vec3 uTint;${kit ? " varying vec2 vShine;" : ""}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uTint, vPicked * 0.72);")
      // Folds, fingers and the shade under the helmet: less of the room's light, and a little less of the lamp's.
      .replace(
        "#include <aomap_fragment>",
        `reflectedLight.indirectDiffuse *= vLight;
         reflectedLight.indirectSpecular *= computeSpecularOcclusion(saturate(dot(geometryNormal, geometryViewDir)), vLight, material.roughness);
         reflectedLight.directDiffuse *= mix(1.0, vLight, 0.35);
         reflectedLight.directSpecular *= vLight;`,
      );
    if (kit) f = f.replace("#include <roughnessmap_fragment>", "float roughnessFactor = vShine.x;").replace("#include <metalnessmap_fragment>", "float metalnessFactor = vShine.y;");
    // Light goes a little way into skin and comes out red where it falls away.
    if (skin) f = f.replace("#include <opaque_fragment>", "float away = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.0);\noutgoingLight += diffuseColor.rgb * vec3(0.30, 0.10, 0.06) * away * (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * 2.0;\n#include <opaque_fragment>");
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `batter-${kit}-${skin}`;
  return m;
}

/** The bones as the drawing reads them, set straight from the poser's numbers. */
class Bones extends THREE.Skeleton {
  constructor(count: number) {
    super(Array.from({ length: count }, () => new THREE.Bone()));
    this.computeBoneTexture();
  }
  override update() {
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
  set(from: Float32Array) {
    const to = this.boneMatrices!;
    for (let b = 0; b * 12 < from.length; b++) {
      const [i, o] = [b * 12, b * 16];
      for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) to[o + col * 4 + row] = from[i + row * 4 + col]!;
      to[o + 3] = to[o + 7] = to[o + 11] = 0;
      to[o + 15] = 1;
    }
  }
}

export class Batter {
  readonly group = new THREE.Group();
  private readonly bones = new Bones(BONES.length);
  private readonly at = new Float32Array(BONES.length * 12);
  private readonly parts: Record<string, THREE.SkinnedMesh> = {};
  private readonly tint: Tint = { uPicked: { value: new Float32Array(BONES.length) }, uTint: { value: new THREE.Color() } };

  private constructor(private readonly file: BatterFile) {}

  static async from(file: BatterFile): Promise<Batter> {
    const b = new Batter(file);
    const [skin, whites, folds, shoes, eyes, brows] = await Promise.all([picture(file, "skin", true), picture(file, "whites", true), picture(file, "folds", false), picture(file, "shoes", true), picture(file, "eyes", true), picture(file, "brows", true)]);
    const kit = material({ vertexColors: true }, b.tint, true);
    const looks: Record<string, THREE.Material> = {
      skin: material({ map: skin, roughness: 0.52 }, b.tint, false, true),
      whites: material({ map: whites, normalMap: folds, normalScale: new THREE.Vector2(0.95, -0.95), roughness: 0.94, side: THREE.DoubleSide }, b.tint),
      shoes: material({ map: shoes, roughness: 0.62, side: THREE.DoubleSide }, b.tint),
      eyes: material({ map: eyes, roughness: 0.18 }, b.tint),
      brows: material({ map: brows, roughness: 0.9, transparent: true, depthWrite: false, side: THREE.DoubleSide }, b.tint),
      kit,
      guardL: kit,
      guardR: kit,
      bat: kit,
    };
    for (const name of Object.keys(file.head.meshes)) {
      const m = new THREE.SkinnedMesh(geometryOf(file, name), looks[name]);
      m.bindMode = THREE.DetachedBindMode;
      m.bind(b.bones, new THREE.Matrix4());
      m.frustumCulled = false; // its points move, its bounds are never read again
      m.castShadow = name !== "brows" && name !== "eyes";
      m.receiveShadow = true;
      b.group.add(m);
      b.parts[name] = m;
    }
    return b;
  }

  /** Stands him as the shot says. `look`: what he is watching (the ball), when that is known. */
  pose(pose: Pose, flip: number, look: V3 | null = null) {
    this.bones.set(poseBones(pose, this.file.head.joints, flip, { at: look }, this.at));
    this.parts.bat!.visible = Boolean(pose.bat_handle && pose.bat_toe);
    // The guard is on the front arm, the one toward the bowler: a left-hander's right.
    this.parts.guardL!.visible = flip > 0;
    this.parts.guardR!.visible = flip < 0;
  }

  /** The parts a picked joint moves, in the accent. */
  pick(handle: Handle | null, flip: number, colour: THREE.ColorRepresentation) {
    const on = bonesMovedBy(handle, flip);
    BONES.forEach((b, i) => (this.tint.uPicked.value[i] = on.has(b) ? 1 : 0));
    this.tint.uTint.value.set(colour);
  }

  dispose() {
    for (const m of Object.values(this.parts)) {
      m.geometry.dispose();
      const look = m.material as THREE.MeshStandardMaterial;
      look.map?.dispose();
      look.normalMap?.dispose();
      look.dispose();
    }
    this.bones.dispose();
  }
}

// ---------- The studio.

/** A room of soft lamps for the light that comes from all round, made once: a sky, a ground, two windows. */
function room(light: boolean): THREE.Scene {
  const s = new THREE.Scene();
  const wall = new THREE.Mesh(
    new THREE.SphereGeometry(10, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { up: { value: new THREE.Color(light ? 0xf3f5f8 : 0x8a93a0).multiplyScalar(light ? 1.15 : 0.62) }, down: { value: new THREE.Color(light ? 0xd9cfbd : 0x4a4038).multiplyScalar(light ? 0.8 : 0.42) } },
      vertexShader: "varying vec3 p; void main() { p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "varying vec3 p; uniform vec3 up; uniform vec3 down; void main() { gl_FragColor = vec4(mix(down, up, smoothstep(-0.35, 0.75, p.y)), 1.0); }",
    }),
  );
  s.add(wall);
  const lamp = (w: number, h: number, power: number, at: V3, colour: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 0.5, 0);
    s.add(m);
  };
  lamp(5, 3, light ? 5 : 7, [3, 6, 5], 0xfff2e0);
  lamp(2, 5, light ? 2.5 : 6, [-6, 3, -4], 0xcfe0ff);
  lamp(1.2, 5, light ? 2 : 4, [6.5, 2, -3], 0xffffff);
  return s;
}

/** A batter in his studio: draw him for a pose, a camera and a pick, as often as asked. */
export interface BatterScene {
  /** Draws now, or as soon as he has arrived; `ground`: with his shadow under him. False while he is on his way. */
  draw: (pose: Pose, camera: Camera, selected?: Handle | null, ground?: boolean) => boolean;
  /** What it draws on: in `el`, or on its own, for drawing the figure into another picture. */
  canvas: HTMLCanvasElement;
  /** True once he can be drawn; false if his file couldn't be fetched. */
  ready: Promise<boolean>;
  dispose: () => void;
}

export interface SceneOptions {
  /** For a light page. */
  light?: boolean;
  /** Whose body: a child's, a teenager's or a grown player's. */
  who?: AgeView;
  /** The canvas's pixels for each unit of its size, at most. */
  sharp?: number;
}

/** With an element, it fills it; without one it is the camera's own size. */
export function createBatterScene(el: HTMLElement | null, options: SceneOptions = {}): BatterScene | null {
  const { light = false, who = "adult", sharp = 2 } = options;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "default" });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, sharp));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = light ? 0.95 : 0.92;
  if (process.env.NODE_ENV === "production") renderer.debug.checkShaderErrors = false; // asking makes the page wait
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.display = "block";

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const around = room(light);
  // Soft light off three lamps: finer than this can't be told apart on him, and took a slow device most of a second.
  scene.environment = pmrem.fromScene(around, 0.03, 0.1, 100, { size: 64 }).texture;
  scene.environmentIntensity = light ? 0.85 : 0.8;
  pmrem.dispose();
  // One warm lamp high in front that throws the shadow; two cool ones behind that draw his edge.
  const key = new THREE.DirectionalLight(0xfff0dc, light ? 2.3 : 2.7);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -0.85, right: 0.85, top: 0.95, bottom: -0.75, near: 0.5, far: 6 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.006;
  key.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0xc4d8ff, light ? 0.7 : 2.6);
  const kick = new THREE.DirectionalLight(0xffe2c0, light ? 0.3 : 0.9);
  // A low one from the camera's side reaches the face under the peak.
  const face = new THREE.DirectionalLight(0xfff4e6, light ? 0.35 : 0.75);
  scene.add(key, key.target, rim, rim.target, kick, kick.target, face, face.target);
  const pool = { value: 0.9 };
  const floor = floorOf(light, pool);
  scene.add(floor);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20);

  let batter: Batter | null = null;
  let gone = false;
  let last: Parameters<BatterScene["draw"]> | null = null;
  let size = "";

  const draw: BatterScene["draw"] = (pose, camera, selected = null, ground = true) => {
    last = [pose, camera, selected, ground];
    const w = el ? el.clientWidth : Math.round(camera.W);
    const h = el ? el.clientHeight : Math.round(camera.H);
    if (!batter || gone || !w || !h) return false;
    // Setting the size clears and rebuilds the canvas, so only when it has changed.
    if (size !== `${w}x${h}`) {
      size = `${w}x${h}`;
      renderer.setSize(w, h, false);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    // He stands in his own body's axes: a left-hander's off side is the other way, seen from there.
    const own = (p: V3) => new THREE.Vector3(p[0], p[1], p[2] * camera.flip);
    const [up, toward] = [own(camera.up), own(camera.toward)];
    const right = new THREE.Vector3().crossVectors(up, toward);
    // An SVG drawn over it keeps its aspect and centres it (preserveAspectRatio "meet"): match that.
    const s = Math.min(w / camera.W, h / camera.H);
    const halfW = w / s / 2 / camera.scale;
    const halfH = h / s / 2 / camera.scale;
    [cam.left, cam.right, cam.top, cam.bottom] = [-halfW, halfW, halfH, -halfH];
    cam.updateProjectionMatrix();
    const middle = own([camera.centre[0], 0, camera.centre[1]]);
    const at = middle.clone().add(up.clone().multiplyScalar((camera.groundY - camera.H / 2) / camera.scale));
    cam.up.copy(up);
    cam.position.copy(at.clone().add(toward.clone().multiplyScalar(5)));
    cam.lookAt(at);
    // The lamps stand round the camera, so he is lit the same way from wherever he is seen.
    const side = right.clone().setY(0).normalize();
    const front = new THREE.Vector3().crossVectors(side, new THREE.Vector3(0, 1, 0)).multiplyScalar(-1);
    if (front.dot(toward) < 0) front.multiplyScalar(-1);
    const stand = (l: THREE.DirectionalLight, x: number, y: number, z: number) => {
      l.target.position.set(middle.x, 0.42, middle.z);
      l.position.copy(l.target.position).addScaledVector(side, x).addScaledVector(front, z);
      l.position.y += y;
      l.target.updateMatrixWorld();
    };
    stand(key, -1.25, 2.3, 1.9);
    stand(rim, 1.7, 1.5, -1.9);
    stand(kick, -2.2, 0.9, -1.2);
    stand(face, 1.4, 0.25, 2.4);
    floor.visible = ground;
    pool.value = Math.min(0.92, halfW * 1.02);
    // Seen level, flat ground is only a line: it is tipped a little toward the camera, enough to show his shadow.
    const tip = Math.max(0, FLOOR_SEEN - Math.asin(Math.min(1, Math.max(0, toward.y))));
    floor.position.set(middle.x, 0, middle.z);
    floor.quaternion.setFromAxisAngle(side, tip).multiply(flatOnGround);

    batter.pose(pose, camera.flip);
    batter.pick(selected, camera.flip, light ? 0xb54700 : 0xff6a00);
    renderer.render(scene, cam);
    return true;
  };

  const ready = fetchBatter(who)
    .then(Batter.from)
    .then(async (b) => {
      scene.add(b.group);
      // The graphics side gets ready for him in its own time, while the page goes on.
      if (!gone) await renderer.compileAsync(scene, cam).catch(() => null);
      // Then his skin, kit and shape are handed over with a first drawing nobody sees. Left to the first picture
      // that copies him, the whole page would stand still until they had arrived.
      if (!gone) {
        cam.position.set(0, 0.5, 5);
        cam.lookAt(0, 0.5, 0);
        renderer.render(scene, cam);
        await drawn(renderer.getContext() as WebGL2RenderingContext);
      }
      if (gone) {
        b.dispose();
        return false;
      }
      batter = b;
      el?.appendChild(canvas); // not before there is something to show: an empty one costs the page as much
      if (last) draw(...last);
      return true;
    })
    .catch(() => false);

  const dispose = () => {
    gone = true;
    batter?.dispose();
    scene.environment?.dispose();
    key.shadow.map?.dispose();
    floor.geometry.dispose();
    (floor.material as THREE.Material).dispose();
    renderer.dispose();
    renderer.forceContextLoss(); // a phone allows only a few of these at once
    canvas.remove();
  };
  return { draw, canvas, ready, dispose };
}

/** Once the graphics side has done all it was asked. Asked now and then, never waited on: the page goes on meanwhile. */
async function drawn(gl: WebGL2RenderingContext): Promise<void> {
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!mark) return;
  gl.flush();
  const until = performance.now() + 15000;
  while (!gl.isContextLost() && performance.now() < until && gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED) await new Promise((r) => setTimeout(r, 30));
  gl.deleteSync(mark);
}

const flatOnGround = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const FLOOR_SEEN = (9 * Math.PI) / 180;
/** The ground: his shadow, in a soft pool of light that fades to nothing, so any page shows through round it. */
function floorOf(light: boolean, pool: { value: number }): THREE.Mesh {
  const m = new THREE.MeshStandardMaterial({ color: light ? 0xb9b2a4 : 0x34343a, roughness: 0.95, transparent: true, envMapIntensity: 0.4 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uPool = pool;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position.xy;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt; uniform float uPool;").replace(
      "#include <opaque_fragment>",
      light
        ? // Only the shadow: on a light page the page itself is the ground.
          "#include <opaque_fragment>\nfloat lit = clamp(dot(reflectedLight.directDiffuse, vec3(0.333)) * 2.6, 0.0, 1.0);\ngl_FragColor = vec4(vec3(0.16, 0.14, 0.11), (1.0 - lit) * 0.42 * smoothstep(uPool, uPool * 0.5, length(vAt)));"
        : "#include <opaque_fragment>\ngl_FragColor.a = smoothstep(uPool, uPool * 0.12, length(vAt)) * 0.95;",
    );
  };
  m.depthWrite = false; // it never hides a foot that stands behind the line it is tipped about
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), m);
  floor.receiveShadow = true;
  floor.renderOrder = -1;
  return floor;
}
