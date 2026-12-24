import * as T from 'three';

// Jointed training dummy in local metres, with the hips at the origin.
export function mannequin() {
  const root = new T.Group();
  const shell = new T.MeshStandardMaterial({ color: 0x565b43, roughness: 0.9 });
  const dark = new T.MeshStandardMaterial({ color: 0x202525 });
  const webbing = new T.MeshStandardMaterial({ color: 0x837955 });
  const face = new T.MeshStandardMaterial({ color: 0x987b55 });
  const glass = new T.MeshStandardMaterial({ color: 0x172126, metalness: 0.38, roughness: 0.22 });
  const orange = new T.MeshBasicMaterial({ color: 0xff9900 }),
    red = new T.MeshBasicMaterial({ color: 0xff2520 }),
    white = new T.MeshBasicMaterial({ color: 0xffffff });
  const sphere = new T.SphereGeometry(1, 24, 18),
    cube = new T.BoxGeometry();
  function part(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    square = false,
  ) {
    const mesh = new T.Mesh(square ? cube : sphere, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    root.add(mesh);
    return mesh;
  }
  part(shell, 0, 0.28, 0, 0.26, 0.37, 0.155);
  part(dark, 0, 0.015, 0, 0.225, 0.13, 0.15);
  part(webbing, 0, 0.31, 0.055, 0.414, 0.45, 0.24, true);
  part(shell, 0, 0.31, 0.172, 0.386, 0.41, 0.034, true);
  for (const side of [-1, 1]) {
    part(shell, 0.113 * side, -0.24, 0, 0.117, 0.33, 0.128).rotation.z = side * 0.11;
    part(dark, 0.15 * side, -0.64, 0, 0.093, 0.28, 0.1);
    part(shell, 0.248 * side, 0.36, 0, 0.096, 0.207, 0.11).rotation.z = side * 0.21;
    part(dark, 0.286 * side, 0.112, 0.05, 0.08, 0.176, 0.087).rotation.z = -side * 0.21;
    part(webbing, 0.259 * side, -0.046, 0.1, 0.068, 0.108, 0.07);
    part(dark, 0.16 * side, 0.465, 0.156, 0.056, 0.26, 0.082, true).rotation.z = side * 0.14;
    part(webbing, 0.16 * side, 0.32, 0.21, 0.05, 0.075, 0.022, true);
    part(shell, 0.123 * side, 0.735, 0, 0.036, 0.068, 0.055);
  }
  for (let i = -1; i <= 1; i++) part(webbing, i * 0.115, 0.155, 0.197, 0.103, 0.119, 0.065, true);
  part(dark, 0, 0.585, 0, 0.118, 0.12, 0.112);
  part(face, 0, 0.742, 0.01, 0.124, 0.164, 0.129);
  part(dark, 0, 0.676, 0.082, 0.112, 0.087, 0.078);
  part(glass, 0, 0.762, 0.114, 0.133, 0.054, 0.058);
  part(shell, 0, 0.842, -0.005, 0.151, 0.115, 0.165);
  part(webbing, 0, 0.822, 0.028, 0.154, 0.021, 0.174);
  part(dark, 0, 0.372, 0.204, 0.144, 0.144, 0.024);
  const badge = part(orange, 0, 0.372, 0.222, 0.129, 0.129, 0.014);
  const cross = [-1, 1].map((side) => {
    const b = part(white, 0, 0.372, 0.243, 0.037, 0.192, 0.015, true);
    b.rotation.z = (side * Math.PI) / 4;
    return b;
  });
  return {
    root,
    update(hold: boolean) {
      badge.material = hold ? red : orange;
      cross.forEach((o) => (o.visible = hold));
    },
    dispose() {
      orange.dispose();
      red.dispose();
    },
  };
}
