// 3D preview. Draws only when something changes.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function start(canvas, get) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(35, 1, 1, 10000), things = new THREE.Group();
  cam.up.set(0, 0, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(-0.6, -0.9, 1.6);
  const side = new THREE.DirectionalLight(0xffffff, 0.7); side.position.set(1, 0.4, 0.5);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f96, 1.5), sun, side, things);
  const turn = new OrbitControls(cam, canvas); turn.maxPolarAngle = Math.PI * 0.49;
  let queued = false, framed = '', moved = false;
  const paint = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; gl.render(scene, cam); }); } };
  turn.addEventListener('change', paint); turn.addEventListener('start', () => { moved = true; });
  function frame() {
    const { state: s } = get(), dir = new THREE.Vector3(-0.35, -1, 1.15).normalize();
    const r = Math.hypot(s.width, s.depth, s.height) / 2, v = (cam.fov * Math.PI) / 360, h = Math.atan(Math.tan(v) * cam.aspect);
    turn.target.set(0, 0, s.height / 3); cam.position.copy(dir.multiplyScalar((r * 1.04) / Math.sin(Math.min(v, h)))).add(turn.target); turn.update();
  }
  function size() {
    const b = canvas.parentElement.getBoundingClientRect(); if (!b.width) return;
    gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.setSize(b.width, b.height, false);
    cam.aspect = b.width / b.height; cam.updateProjectionMatrix(); if (!moved) frame(); paint();
  }
  function show() {
    const { state: s, model, sel, lift } = get();
    things.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); things.clear();
    const off = s.clearance / 2 + (s.style === 'tray' ? s.wall / 2 : 0);
    const solid = (m, color) => {
      const geo = new THREE.BufferGeometry(), pos = new Float32Array(m.t.length * 9);
      m.t.forEach((t, i) => t.forEach((k, j) => pos.set(m.v[k], i * 9 + j * 3)));
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.65, flatShading: true }));
      mesh.position.set(off - s.width / 2, off - s.depth / 2, 0); things.add(mesh);
      const c = mesh.material.color;
      if (0.3 * c.r + 0.6 * c.g + 0.1 * c.b < 0.03) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 35), new THREE.LineBasicMaterial({ color: 0x9a9ea5 }))); // dark parts need visible edges
      return mesh;
    };
    for (const p of model.parts) solid(p.mesh, sel?.boxes.includes(p.id) ? '#ffc928' : s.color);
    for (const p of model.links) {
      const o = solid(p.mesh, s.color2); o.rotation.z = (p.turn * Math.PI) / 2;
      o.position.x += p.at[0]; o.position.y += p.at[1]; o.position.z = lift ? s.grip + 14 : 0;
    }
    const box = new THREE.BoxGeometry(s.width, s.depth, s.height + 6), ghost = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0x8a8f96 }));
    box.dispose(); ghost.position.z = (s.height + 6) / 2 - 0.5; things.add(ghost);
    const key = [s.width, s.depth, s.height].join(); if (key !== framed) { framed = key; moved = false; frame(); }
    paint();
  }
  const ro = new ResizeObserver(size); ro.observe(canvas.parentElement); size();
  return { show };
}
