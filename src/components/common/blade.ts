import * as THREE from "three";

/**
 * A bat's blade at unit size (2 wide, 1 long from its shoulders to its toe, 2 deep): the shoulders
 * widening from the handle, a hitting face hardly bowed (+z), thin edges, and a spine behind that
 * swells toward the middle of the bat, so which way the face looks can be seen from any side.
 */
export function bladeGeometry(): THREE.BufferGeometry {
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
