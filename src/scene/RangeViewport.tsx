import { useEffect, useRef } from 'react';
import * as T from 'three';
import type { DrillConfig, SequenceStep, DrillPhase } from '../types';

import { trailRate } from '../lib/settings';
import { ForestTargets } from './ForestTargets';
import type { ShotOutcome } from '../types';
type Props = {
  speed: number;
  flow: number;
  drill: DrillConfig;
  phase: DrillPhase;
  step: SequenceStep | null;
  down: boolean;
  lastOutcome?: ShotOutcome | null;
};
function paint(label: string, color: string) {
  const el = document.createElement('canvas');
  el.width = el.height = 512;
  const c = el.getContext('2d')!;
  c.fillStyle = color;
  c.fillRect(0, 0, 512, 512);
  c.strokeStyle = '#21272a';
  c.lineWidth = 10;
  for (const r of [238, 188]) {
    c.beginPath();
    c.arc(256, 256, r, 0, Math.PI * 2);
    c.stroke();
  }
  c.fillStyle = '#171b1d';
  c.font = '900 245px Arial';
  c.textAlign = 'center';
  if (label.length > 1) c.font = '900 176px Arial';
  c.fillText(label, 256, label.length > 1 ? 317 : 340);
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 512,
      y = Math.random() * 512;
    c.fillStyle = i % 3 ? '#18150f25' : '#ffffff55';
    c.fillRect(x, y, Math.random() * 4, Math.random() * 3);
  }
  for (let i = 0; i < 75; i++) {
    c.fillStyle = '#352d2455';
    c.beginPath();
    c.arc(Math.random() * 512, Math.random() * 512, Math.random() * 6, 0, 7);
    c.fill();
  }
  const map = new T.CanvasTexture(el);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshStandardMaterial({
    map,
    roughness: 0.65,
    metalness: 0.15,
    emissiveMap: map,
    emissive: color === '#deded6' ? 0x222222 : 0xaaaaaa,
  });
}
export function RangeViewport(props: Props) {
  const ref = useRef<HTMLDivElement>(null),
    live = useRef(props),
    video = useRef<HTMLVideoElement>(null);
  live.current = props;
  const { drill, phase } = props,
    forest = drill.id === 'forest';
  useEffect(() => {
    const v = video.current;
    if (v) {
      v.playbackRate = trailRate(props.speed, props.flow);
      if (phase === 'active' || phase === 'idle') void v.play().catch(() => {});
      else v.pause();
    }
  }, [phase, forest, props.speed, props.flow]);
  useEffect(() => {
    if (forest) return;
    const el = ref.current!;
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-5, 5, 3, -3, 0.1, 100);
    camera.position.z = 12;
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const light = new T.DirectionalLight(0xfff5dc, 2.25);
    light.position.set(-3, 7, 4);
    scene.add(light, new T.HemisphereLight(0xe5efff, 0x7a7062, 1.65));
    const steel = new T.MeshStandardMaterial({ color: 0x464f56, metalness: 0.52 }),
      black = new T.MeshStandardMaterial({ color: 0x191f23 }),
      stripe = new T.MeshStandardMaterial({ color: 0xf29919 });
    const bolt = new T.MeshStandardMaterial({ color: 0x848886 });
    const stop = paint('×', '#ff5147');
    const mats = new Set<T.Material>([stop]);
    const n = drill.targets.length;
    const far = drill.id === 'multi_depth';
    const cadence = drill.id === 'cadence';
    const models = drill.targets.map(({ id }, i) => {
      const root = new T.Group(),
        hinge = new T.Group();
      scene.add(root);
      root.add(hinge);
      function box(
        p: T.Group,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        m: T.Material,
      ) {
        const b = new T.Mesh(new T.BoxGeometry(w, h, d), m);
        b.position.set(x, y, z);
        p.add(b);
      }
      const label = cadence ? 'ABC'[i] : far ? String(-drill.targets[i].z) : id;
      const idle = paint(label, '#deded6'),
        on = paint(label, '#ffae17');
      mats.add(idle);
      mats.add(on);
      const shadow = new T.Mesh(
        new T.CircleGeometry(1, 48),
        new T.MeshBasicMaterial({ transparent: true, opacity: 0.48, color: 0x000000 }),
      );
      shadow.scale.set(0.91, 0.095, 1);
      shadow.position.set(0.08, -0.04, -0.3);
      root.add(shadow);
      box(root, 0, 0.04, 0, 1.1, 0.14, 0.6, black);
      box(root, 0, 0.14, 0, 0.8, 0.12, 0.42, steel);
      box(root, 0, 0.16, 0.22, 0.65, 0.035, 0.01, stripe);
      box(hinge, 0, 1, 0, 0.16, 1.85, 0.14, steel);
      box(hinge, 0, 0.72, 0.08, 0.085, 1.06, 0.04, black);
      for (const side of [-1, 1]) {
        box(root, side * 0.48, 0.06, 0.12, 0.1, 0.16, 0.5, steel);
        box(hinge, side * 0.08, 1.11, 0.09, 0.035, 0.15, 0.01, stripe);
      }
      function disc(r: number, y: number, z: number, mat: T.Material) {
        const mesh = new T.Mesh(new T.CylinderGeometry(r, r, 0.09, 64), mat);
        mesh.rotation.x = Math.PI / 2;
        mesh.rotateY(Math.PI / 2);
        mesh.position.set(0, y, z);
        hinge.add(mesh);
        return mesh;
      }
      let plate: T.Mesh<T.BufferGeometry, T.Material>;
      if (cadence) {
        // Chamfered, folded steel panels with an inset enamel face.
        const shape = new T.Shape();
        shape.moveTo(-0.59, -0.94);
        for (const [x, y] of [
          [0.59, -0.94],
          [0.74, -0.79],
          [0.74, 0.74],
          [0.49, 0.99],
          [-0.49, 0.99],
          [-0.74, 0.74],
          [-0.74, -0.79],
        ])
          shape.lineTo(x, y);
        shape.closePath();
        const rim = new T.Mesh(
          new T.ExtrudeGeometry(shape, {
            depth: 0.085,
            bevelSegments: 3,
            bevelThickness: 0.025,
            bevelSize: 0.025,
          }),
          steel,
        );
        rim.position.set(0, 1.69, 0.12);
        hinge.add(rim);
        const face = new T.ShapeGeometry(shape);
        const pos = face.attributes.position,
          uv = face.attributes.uv;
        for (let k = 0; k < pos.count; k++) uv.setXY(k, pos.getX(k) / 1.6 + 0.5, pos.getY(k) / 2.1 + 0.5);
        plate = new T.Mesh(face, idle);
        plate.position.set(0, 1.69, 0.24);
        hinge.add(plate);
        for (const x of [-0.53, 0.53])
          for (const y of [-0.74, 0.72]) disc(0.043, 1.69 + y, 0.245, steel).position.x = x;
      } else {
        disc(0.755, 1.92, 0.13, black);
        disc(0.732, 1.93, 0.19, bolt);
        plate = disc(0.7, 1.93, 0.25, idle);
        for (const x of [-0.41, 0.41])
          for (const y of [-0.41, 0.41]) disc(0.034, 1.93 + y, 0.31, steel).position.x = x;
      }
      return { root, hinge, idle, on, plate, i, id };
    });
    let height = 6;
    function resize() {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      height = (10 * h) / w;
      camera.top = height / 2;
      camera.bottom = -height / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    const obs = new ResizeObserver(resize);
    obs.observe(el);
    resize();
    let raf = 0;
    function render() {
      const { phase, step, down } = live.current;
      for (const { root, hinge, plate, idle, on, i, id } of models) {
        const active = step?.targetId === id,
          preview = phase === 'idle' || phase === 'report';
        const side = i - (n - 1) / 2;
        const size =
          Math.min(height * 0.153, n === 5 ? 0.89 : 1.2) * (n === 5 ? 0.82 + Math.abs(side) * 0.09 : 1);
        const depth = far ? Math.pow(16 / -drill.targets[i].z, 0.78) : 1;
        root.scale.setScalar(size * depth);
        root.position.set(
          side * (n === 5 ? 1.76 : n === 2 ? 5.6 : 2.6),
          -height * (far ? 0.155 + 0.115 * depth : 0.205 + 0.032 * Math.abs(side)),
          0,
        );
        root.rotation.x = 0.105;
        root.rotation.y = -side * 0.058;
        root.visible = true;
        const hidden = active ? down : !preview && drill.id === 'popup_tactical';
        hinge.rotation.x += ((hidden ? (cadence ? -0.35 : -1.54) : 0) - hinge.rotation.x) * 0.35;
        plate.material = active ? (step?.action === 'hold' ? stop : on) : idle;
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(render);
    }
    render();
    return () => {
      cancelAnimationFrame(raf);
      obs.disconnect();
      scene.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose();
          mats.add(o.material);
        }
      });
      mats.forEach((m) => {
        if ('map' in m) (m.map as T.Texture)?.dispose();
        m.dispose();
      });

      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [drill, forest]);
  const base = import.meta.env.BASE_URL || '/';
  return (
    <div
      className={forest ? 'world trail' : 'world'}
      ref={ref}
      style={forest ? undefined : { backgroundImage: `url('${base}range.png')` }}
    >
      {forest && (
        <>
          <video ref={video} src={`${base}trail-flow.mp4`} preload="auto" loop muted playsInline />
          <ForestTargets
            phase={phase}
            step={props.step}
            down={props.down}
            lastOutcome={props.lastOutcome}
            speed={props.speed}
            flow={props.flow}
          />
          <div className="leaves west" style={{ backgroundImage: `url('${base}bramble.png')` }} />
          <div className="leaves east" style={{ backgroundImage: `url('${base}bramble.png')` }} />
          {props.down && props.lastOutcome === 'false_trigger' && <div className="forestAlert" />}
          {props.down && props.lastOutcome === 'hit' && <div className="forestHitFlash" />}
        </>
      )}
    </div>
  );
}
