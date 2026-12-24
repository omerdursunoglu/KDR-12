import { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { DrillPhase, SequenceStep, ShotOutcome } from '../types';

type Props = {
  phase: DrillPhase;
  step: SequenceStep | null;
  down: boolean;
  lastOutcome?: ShotOutcome | null;
  speed: number;
  flow: number;
};

type ActorState = {
  pivot: T.Group;
  model: T.Group;
  baseScale: number;
  targetX: number;
  targetZ: number;
  baseYaw: number;
  sideSign: number; // -1 left, +1 right
  spawnAt: number;
  downAt: number | null;
  wasDown: boolean;
  outcome: ShotOutcome | null;
  active: boolean;
  seed: number;
};

type BurstParticle = {
  mesh: T.Mesh;
  vel: T.Vector3;
  rotVel: T.Vector3;
  life: number;
  maxLife: number;
};

function createForestEnvTexture(): T.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Forest sky -> canopy -> deep trunks -> warm leaf-litter floor
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#eef5dc'); // sunlit upper sky gap
  grad.addColorStop(0.22, '#9cb86e'); // bright canopy leaves
  grad.addColorStop(0.45, '#4c6533'); // mid foliage
  grad.addColorStop(0.56, '#2e3c22'); // shaded tree line
  grad.addColorStop(0.68, '#5f4c35'); // warm trail floor
  grad.addColorStop(1.0, '#3a2d1e'); // dark earth bounce
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Dappled warm sun lobe from upper-right (matches trail-flow.mp4)
  const sun = ctx.createRadialGradient(w * 0.68, h * 0.24, 2, w * 0.68, h * 0.24, w * 0.22);
  sun.addColorStop(0, 'rgba(255, 248, 214, 0.95)');
  sun.addColorStop(0.35, 'rgba(240, 232, 168, 0.45)');
  sun.addColorStop(1, 'rgba(240, 232, 168, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // Soft canopy bounce on left
  const bounce = ctx.createRadialGradient(w * 0.24, h * 0.42, 4, w * 0.24, h * 0.42, w * 0.28);
  bounce.addColorStop(0, 'rgba(176, 206, 134, 0.45)');
  bounce.addColorStop(1, 'rgba(176, 206, 134, 0)');
  ctx.fillStyle = bounce;
  ctx.fillRect(0, 0, w, h);

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.mapping = T.EquirectangularReflectionMapping;
  return tex;
}

function createContactShadowTexture(): T.CanvasTexture {
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(10, 14, 6, 0.90)');
  g.addColorStop(0.4, 'rgba(14, 18, 9, 0.58)');
  g.addColorStop(0.75, 'rgba(18, 22, 12, 0.22)');
  g.addColorStop(1, 'rgba(18, 22, 12, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new T.CanvasTexture(canvas);
  return tex;
}

function tuneMaterialsForForest(root: T.Object3D, maxAnisotropy: number) {
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) {
      if (!(mat instanceof T.MeshStandardMaterial)) continue;
      const n = mat.name || '';
      if (mat.map) {
        mat.map.anisotropy = maxAnisotropy;
        mat.map.colorSpace = T.SRGBColorSpace;
      }
      if (mat.normalMap) {
        mat.normalMap.anisotropy = maxAnisotropy;
      }
      if (/Optic_Glass|Eye_Iris|Eye_White/i.test(n)) {
        mat.envMapIntensity = 1.35;
      } else if (/Gunmetal|Zipper_Metal|Pin_Badge/i.test(n)) {
        mat.envMapIntensity = 1.2;
      } else if (/Skin/i.test(n)) {
        mat.roughness = Math.max(mat.roughness, 0.56);
        mat.envMapIntensity = 0.55;
      } else if (/Helmet_Tan|Boot_Tan|Boot_Dark/i.test(n)) {
        mat.envMapIntensity = 0.7;
      } else {
        // Matte fabrics, camo, vest, keffiyeh, balaclava
        mat.roughness = Math.max(mat.roughness, 0.86);
        mat.envMapIntensity = 0.48;
      }
      mat.needsUpdate = true;
    }
  });
}

function normalizeCharacter(
  scene: T.Group,
  targetHeight: number,
  shadowTex: T.Texture,
  maxAnisotropy: number,
): T.Group {
  tuneMaterialsForForest(scene, maxAnisotropy);
  const holder = new T.Group();
  holder.add(scene);

  // Measure world bounds & ground feet cleanly at y = 0, centered on X/Z
  scene.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(scene);
  const size = new T.Vector3();
  const center = new T.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = size.y > 0.01 ? targetHeight / size.y : 1;
  scene.scale.setScalar(scale);
  scene.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

  // Ground contact shadow ellipse directly under boots
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1.32, 0.92),
    new T.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.92,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(-0.08, 0.015, -0.04);
  holder.add(shadow);

  return holder;
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

function easeInCubic(t: number) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c;
}

// Four natural cover-emergence offsets for organic variety per step
const LANE_VARIATIONS = [
  { dx: 0.0, dz: 0.0, yaw: 0.0 },
  { dx: -0.14, dz: 0.35, yaw: 0.1 },
  { dx: 0.16, dz: -0.32, yaw: -0.12 },
  { dx: -0.06, dz: 0.18, yaw: 0.06 },
];

export function ForestTargets(props: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef(props);
  liveRef.current = props;
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const scene = new T.Scene();
    // Subtle woodland atmospheric haze lifts blacks into natural daylight scatter
    scene.fog = new T.FogExp2(0x6e805e, 0.024);

    // Matches eye-level perspective of trail-flow.mp4 (horizon near vertical center)
    const camera = new T.PerspectiveCamera(42, 16 / 9, 0.15, 60);
    camera.position.set(0, 1.54, 0);
    camera.lookAt(0, 1.34, -10);

    const renderer = new T.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // Procedural forest IBL so metals, visor/optic, eyes & leather reflect woodland light
    const pmrem = new T.PMREMGenerator(renderer);
    const rawEnvTex = createForestEnvTexture();
    const envRT = pmrem.fromEquirectangular(rawEnvTex);
    scene.environment = envRT.texture;
    rawEnvTex.dispose();

    const shadowTex = createContactShadowTexture();

    // Stronger natural contrast between warm dappled sun key and cool canopy shade
    const sunKey = new T.DirectionalLight(0xffedc2, 3.05);
    sunKey.position.set(5.2, 9.8, 4.6);
    sunKey.castShadow = true;
    sunKey.shadow.mapSize.set(1024, 1024);
    sunKey.shadow.camera.near = 2;
    sunKey.shadow.camera.far = 26;
    sunKey.shadow.camera.left = -6;
    sunKey.shadow.camera.right = 6;
    sunKey.shadow.camera.top = 6;
    sunKey.shadow.camera.bottom = -2;
    sunKey.shadow.bias = -0.0005;
    sunKey.shadow.normalBias = 0.025;
    sunKey.shadow.radius = 3.6;

    const canopyHemi = new T.HemisphereLight(0xc2df9e, 0x4b3b28, 0.96);

    const backRim = new T.DirectionalLight(0xdef2b8, 1.15);
    backRim.position.set(-3.4, 6.2, -5.2);

    const shadeFill = new T.DirectionalLight(0x9fb8a0, 0.34);
    shadeFill.position.set(-4.5, 2.0, 4.0);

    scene.add(sunKey, canopyHemi, backRim, shadeFill);

    // Transparent shadow-catcher ground plane for cast dappled shadows
    const ground = new T.Mesh(
      new T.PlaneGeometry(18, 18),
      new T.ShadowMaterial({ color: 0x0f1608, opacity: 0.54 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -6.5);
    ground.receiveShadow = true;
    scene.add(ground);

    // Particle pool for realistic dust/leaf impact burst when target B is hit
    const burstGeo = new T.DodecahedronGeometry(0.032, 0);
    const leafMat = new T.MeshStandardMaterial({ color: 0x5e6e3e, roughness: 0.95 });
    const dustMat = new T.MeshStandardMaterial({ color: 0x8d7b63, roughness: 0.98, transparent: true, opacity: 0.85 });
    const particles: BurstParticle[] = [];

    function spawnImpactBurst(origin: T.Vector3, count = 14) {
      for (let i = 0; i < count; i++) {
        const isDust = i % 2 === 0;
        const mesh = new T.Mesh(burstGeo, isDust ? dustMat : leafMat);
        mesh.position.copy(origin);
        mesh.position.x += (Math.random() - 0.5) * 0.25;
        mesh.position.y += (Math.random() - 0.5) * 0.3;
        const s = isDust ? 0.8 + Math.random() * 1.1 : 0.65 + Math.random() * 0.9;
        mesh.scale.set(s, s * (isDust ? 1 : 0.35), s);
        scene.add(mesh);
        particles.push({
          mesh,
          vel: new T.Vector3(
            (Math.random() - 0.5) * 2.8,
            0.8 + Math.random() * 2.4,
            0.4 + Math.random() * 1.8,
          ),
          rotVel: new T.Vector3(
            (Math.random() - 0.5) * 9,
            (Math.random() - 0.5) * 9,
            (Math.random() - 0.5) * 9,
          ),
          life: 0,
          maxLife: 0.42 + Math.random() * 0.35,
        });
      }
    }

    const actors: Record<'A' | 'B', ActorState | null> = { A: null, B: null };
    let disposed = false;
    const base = import.meta.env.BASE_URL || '/';
    const loader = new GLTFLoader();

    function createActor(key: 'A' | 'B', gltfScene: T.Group, height: number): ActorState {
      const pivot = new T.Group();
      const model = normalizeCharacter(gltfScene, height, shadowTex, maxAnisotropy);
      pivot.add(model);
      pivot.visible = false;
      scene.add(pivot);
      return {
        pivot,
        model,
        baseScale: 1,
        targetX: key === 'A' ? -1.42 : 1.56,
        targetZ: key === 'A' ? -5.1 : -5.55,
        baseYaw: key === 'A' ? 0.26 : -0.26,
        sideSign: key === 'A' ? -1 : 1,
        spawnAt: performance.now(),
        downAt: null,
        wasDown: false,
        outcome: null,
        active: false,
        seed: key === 'A' ? 0.4 : 2.1,
      };
    }

    Promise.all([
      loader.loadAsync(`${base}models/hedef_a.glb`),
      loader.loadAsync(`${base}models/hedef_b.glb`),
    ])
      .then(([gltfA, gltfB]) => {
        if (disposed) return;
        actors.A = createActor('A', gltfA.scene, 1.78);
        actors.B = createActor('B', gltfB.scene, 1.76);
        setLoaded(true);
      })
      .catch(() => {
        // Keep silent fallback so stage still renders video cleanly
      });

    function resize() {
      if (!el) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    let lastStepKey = -1;
    let lastDown = false;
    let lastFrame = performance.now();
    let raf = 0;

    function configureStep(key: 'A' | 'B', step: SequenceStep, now: number) {
      const actor = actors[key];
      const other = actors[key === 'A' ? 'B' : 'A'];
      if (!actor || !other) return;

      const isRight = step.targetId === '2';
      const sideSign = isRight ? 1 : -1;
      const v = LANE_VARIATIONS[(step.variant ?? 0) % LANE_VARIATIONS.length];

      // Keep targets cleanly framed inside narrower viewports (e.g. drawer open)
      const spreadScale = Math.max(0.66, Math.min(1, camera.aspect / 1.38));

      // Natural trail-side depth: left ~5.1 m visual (9 m label), right ~5.7 m visual (12 m label)
      actor.sideSign = sideSign;
      actor.targetX = (sideSign * (isRight ? 1.56 : 1.38) + v.dx * sideSign) * spreadScale;
      actor.targetZ = (isRight ? -5.95 : -5.35) + v.dz;
      // Face inward slightly toward shooter on the trail center
      actor.baseYaw = -sideSign * 0.24 + v.yaw;
      actor.spawnAt = now;
      actor.downAt = null;
      actor.wasDown = false;
      actor.outcome = null;
      actor.active = true;
      actor.seed = (step.stepIndex * 1.73 + (step.variant ?? 0) * 0.9) % 10;
      actor.pivot.visible = true;

      other.active = false;
      other.downAt = null;
      other.wasDown = false;
      other.pivot.visible = false;
    }

    function updateActor(actor: ActorState, isPreview: boolean, now: number, tSec: number, speedFactor: number) {
      if (!actor.active && !isPreview) {
        actor.pivot.visible = false;
        return;
      }

      actor.pivot.visible = true;

      if (isPreview) {
        // Calm forest preview: A on left, B on right peeking gently behind the brambles
        const breathe = Math.sin(tSec * 1.8 + actor.seed) * 0.012;
        const sway = Math.sin(tSec * 0.9 + actor.seed) * 0.025;
        actor.pivot.position.set(actor.targetX, 0, actor.targetZ);
        actor.pivot.rotation.set(0, actor.baseYaw + sway, Math.sin(tSec * 0.7 + actor.seed) * 0.012);
        actor.model.scale.set(1, 1 + breathe, 1);
        actor.model.rotation.set(0, 0, 0);
        actor.model.position.set(0, 0, 0);
        return;
      }

      // Active run: subtle forward approach matching walking speed
      const elapsed = Math.max(0, (now - actor.spawnAt) / 1000);
      const emerge = easeOutCubic(elapsed / 0.23);
      const walkDrift = Math.min(0.65, elapsed * 0.16 * speedFactor);

      let x = actor.targetX + actor.sideSign * (1 - emerge) * 0.72;
      let y = -0.22 * (1 - emerge);
      let z = actor.targetZ + walkDrift;
      let pitch = 0;
      let yaw = actor.baseYaw + Math.sin(tSec * 1.25 + actor.seed) * 0.04;
      let roll = actor.sideSign * (1 - emerge) * -0.14 + Math.sin(tSec * 0.95 + actor.seed) * 0.015;
      let breathe = Math.sin(tSec * 2.4 + actor.seed) * 0.014;

      if (actor.wasDown && actor.downAt !== null) {
        const dt = Math.max(0, (now - actor.downAt) / 1000);
        const drop = easeInCubic(dt / 0.34);
        if (actor.outcome === 'hit') {
          // Crisp ballistic stagger backward & drop into foliage
          const recoil = easeOutCubic(dt / 0.08);
          z -= recoil * 0.42 + drop * 0.25;
          y -= drop * 1.55;
          pitch = -recoil * 0.38 - drop * 0.45;
          yaw += actor.sideSign * recoil * 0.22;
          roll += -actor.sideSign * drop * 0.18;
          breathe = 0;
        } else if (actor.outcome === 'false_trigger') {
          // Flinch back sideways when friendly A is hit
          const flinch = easeOutCubic(dt / 0.1);
          x += actor.sideSign * flinch * 0.38;
          y -= drop * 0.65;
          pitch = -flinch * 0.22;
          roll += actor.sideSign * flinch * 0.16;
          breathe = 0;
        } else {
          // Timeout / correct hold: tactical withdrawal back behind cover
          x += actor.sideSign * drop * 0.85;
          y -= drop * 0.45;
          roll += actor.sideSign * drop * 0.12;
          breathe = 0;
        }
        if (dt > 0.42) {
          actor.pivot.visible = false;
        }
      }

      actor.pivot.position.set(x, y, z);
      actor.pivot.rotation.set(0, yaw, roll);
      actor.model.rotation.set(pitch, 0, 0);
      actor.model.position.set(0, 0, 0);
      actor.model.scale.set(1, 1 + breathe, 1);
    }

    function animate() {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastFrame) / 1000);
      lastFrame = now;
      const tSec = now / 1000;

      const { phase, step, down, lastOutcome, speed, flow } = liveRef.current;
      const speedFactor = (speed / 4) * (flow / 100);

      // Gentle dappled canopy light shimmer while moving along the trail
      const dapple = Math.sin(tSec * (0.9 * speedFactor)) * 0.22 + Math.sin(tSec * (2.1 * speedFactor)) * 0.1;
      sunKey.intensity = 3.05 + dapple;

      if (actors.A && actors.B) {
        const isPreview = phase === 'idle' || phase === 'report';
        if (isPreview) {
          lastStepKey = -1;
          lastDown = false;
          const spreadScale = Math.max(0.62, Math.min(1, camera.aspect / 1.35));
          actors.A.targetX = -1.38 * spreadScale;
          actors.A.targetZ = -5.55;
          actors.A.baseYaw = 0.26;
          actors.A.sideSign = -1;
          actors.A.wasDown = false;
          actors.B.targetX = 1.44 * spreadScale;
          actors.B.targetZ = -5.75;
          actors.B.baseYaw = -0.26;
          actors.B.sideSign = 1;
          actors.B.wasDown = false;
          updateActor(actors.A, true, now, tSec, speedFactor);
          updateActor(actors.B, true, now, tSec, speedFactor);
        } else if (phase === 'active' && step) {
          const activeKey: 'A' | 'B' = step.action === 'hold' ? 'A' : 'B';
          if (step.stepIndex !== lastStepKey) {
            lastStepKey = step.stepIndex;
            lastDown = false;
            configureStep(activeKey, step, now);
          }
          if (down && !lastDown) {
            lastDown = true;
            const a = actors[activeKey];
            if (a) {
              a.wasDown = true;
              a.downAt = now;
              a.outcome = lastOutcome ?? null;
              if (lastOutcome === 'hit') {
                spawnImpactBurst(new T.Vector3(a.pivot.position.x, a.pivot.position.y + 1.18, a.pivot.position.z + 0.15));
              }
            }
          }
          updateActor(actors.A, false, now, tSec, speedFactor);
          updateActor(actors.B, false, now, tSec, speedFactor);
        } else {
          // Countdown or idle-between-steps
          lastStepKey = -1;
          lastDown = false;
          actors.A.pivot.visible = false;
          actors.B.pivot.visible = false;
        }
      }

      // Update dust/leaf burst particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          scene.remove(p.mesh);
          particles.splice(i, 1);
          continue;
        }
        p.vel.y -= 6.5 * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.rotation.x += p.rotVel.x * dt;
        p.mesh.rotation.y += p.rotVel.y * dt;
        p.mesh.rotation.z += p.rotVel.z * dt;
        const fade = 1 - p.life / p.maxLife;
        p.mesh.scale.multiplyScalar(0.985 + 0.015 * fade);
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    }

    raf = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      for (const p of particles) scene.remove(p.mesh);
      burstGeo.dispose();
      leafMat.dispose();
      dustMat.dispose();
      shadowTex.dispose();
      envRT.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        if (obj instanceof T.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if ('map' in m && m.map instanceof T.Texture) m.map.dispose();
            if ('normalMap' in m && m.normalMap instanceof T.Texture) m.normalMap.dispose();
            m.dispose();
          }
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      className={'forest3d ' + (loaded ? 'ready' : '')}
      aria-label="Orman hedef modelleri"
    />
  );
}
