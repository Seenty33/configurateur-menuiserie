import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useStore } from '../store';
import { outer } from '../model/layout';
import { Furniture } from './Furniture';
import { capture, useVisual } from '../visual';

const S = 0.001;

function Room() {
  const niche = useStore((s) => s.config.niche);
  const W = niche.width * S;
  const H = niche.height * S;
  const D = niche.depth * S;
  const wall = 0.12;
  const wallColor = '#fbfbfa';
  return (
    <group>
      {/* Sol */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 1.5]} receiveShadow>
        <planeGeometry args={[W + 6, 6]} />
        <meshStandardMaterial color="#ecebe8" roughness={0.9} />
      </mesh>
      {/* Mur du fond */}
      <mesh position={[0, (H + 0.4) / 2, -wall / 2]} receiveShadow>
        <boxGeometry args={[W + 2 * wall + 3, H + 0.4, wall]} />
        <meshStandardMaterial color={wallColor} roughness={0.95} />
      </mesh>
      {/* Retours de niche (gauche / droite) */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (W / 2 + wall / 2), (H + 0.4) / 2, D / 2]} receiveShadow castShadow>
          <boxGeometry args={[wall, H + 0.4, D]} />
          <meshStandardMaterial color={wallColor} roughness={0.95} />
        </mesh>
      ))}
      {/* Soffite au-dessus de la niche */}
      <mesh position={[0, H + 0.2, D / 2]} receiveShadow>
        <boxGeometry args={[W, 0.4, D]} />
        <meshStandardMaterial color={wallColor} roughness={0.95} />
      </mesh>
    </group>
  );
}

interface DimLabel {
  pos: [number, number, number];
  text: string;
}

/** Cotes affichées : largeur totale, hauteur, largeur intérieure de chaque colonne. */
function useDimLabels(): DimLabel[] {
  const config = useStore((s) => s.config);
  const show = useStore((s) => s.showDims);
  return useMemo(() => {
    if (!show) return [];
    const o = outer(config);
    const x0 = -config.niche.width / 2 + config.fitGap;
    const front = (o.depth + 60) * S;
    const labels: DimLabel[] = [
      { pos: [0, (o.height + 120) * S, front], text: `${o.width} mm` },
      { pos: [(x0 - 140) * S, (o.height / 2) * S, front], text: `${o.height} mm` },
    ];
    let x = x0 + config.thickness;
    for (const col of config.columns) {
      labels.push({ pos: [(x + col.width / 2) * S, (config.plinth / 2) * S, front], text: String(col.width) });
      x += col.width + config.thickness;
    }
    return labels;
  }, [config, show]);
}

const labelEls: { current: (HTMLDivElement | null)[] } = { current: [] };

/** Projette les cotes 3D sur l'écran à chaque image (mise à jour directe du DOM, sans re-rendu React). */
function LabelProjector() {
  const labels = useDimLabels();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    labels.forEach((l, i) => {
      const el = labelEls.current[i];
      if (!el) return;
      v.set(...l.pos).project(camera);
      el.style.display = v.z > 1 ? 'none' : '';
      el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`;
    });
  });
  return null;
}

function LabelOverlay() {
  const labels = useDimLabels();
  return (
    <div className="dim-layer" aria-hidden>
      {labels.map((l, i) => (
        <div key={i} ref={(el) => void (labelEls.current[i] = el)} className="dim-label">
          {l.text}
        </div>
      ))}
    </div>
  );
}

/** Recadre la caméra quand les dimensions de la niche changent. */
function CameraRig({ controls }: { controls: React.RefObject<OrbitControlsImpl | null> }) {
  const { camera, size } = useThree();
  const { width, height } = useStore((s) => s.config.niche);
  const recenter = useVisual((s) => s.recenter);
  const aspect = size.width / Math.max(1, size.height);
  useEffect(() => {
    const W = width * S + 0.6; // marge pour les cotes
    const H = height * S + 0.5;
    const tan = Math.tan(THREE.MathUtils.degToRad(40 / 2));
    const dist = Math.max(H / 2 / tan, W / 2 / (tan * aspect)) * 1.08 + 0.4;
    camera.position.set(dist * 0.18, H * 0.55, dist);
    controls.current?.target.set(0, (height * S) / 2, 0.3);
    controls.current?.update();
  }, [width, height, aspect, camera, controls, recenter]);
  return null;
}

/** Ombre portée seule, pour poser le meuble sur la photo. */
function ShadowFloor() {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 1]} receiveShadow>
      <planeGeometry args={[12, 12]} />
      <shadowMaterial opacity={0.28} />
    </mesh>
  );
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

/**
 * Fournit la capture du photomontage : photo recadrée comme à l'écran (cover)
 * + rendu 3D par-dessus. Dimensions multiples de 16, côté max `maxSide`.
 */
function Capturer({ photo }: { photo: string | null }) {
  const { gl, scene, camera, size } = useThree();
  useEffect(() => {
    capture.current = async (maxSide) => {
      const scale = Math.min(maxSide / Math.max(size.width, size.height), 4);
      const W = Math.max(256, Math.floor((size.width * scale) / 16) * 16);
      const H = Math.max(256, Math.floor((size.height * scale) / 16) * 16);
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#f6f6f4';
      ctx.fillRect(0, 0, W, H);
      if (photo) {
        const img = await loadImage(photo);
        const k = Math.max(W / img.width, H / img.height);
        const dw = img.width * k;
        const dh = img.height * k;
        ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      }
      // Rendu immédiatement suivi de la copie : pas besoin de preserveDrawingBuffer.
      gl.render(scene, camera);
      ctx.drawImage(gl.domElement, 0, 0, W, H);
      return canvas.toDataURL('image/jpeg', 0.85);
    };
    return () => {
      capture.current = null;
    };
  }, [gl, scene, camera, size, photo]);
  return null;
}

export function Scene() {
  const step = useStore((s) => s.step);
  const photo = useVisual((s) => s.photo);
  const photoMode = step === 'visuel' && !!photo;
  const controls = useRef<OrbitControlsImpl | null>(null);
  const select = useStore((s) => s.select);
  return (
    <>
    {photoMode && <div className="photo-bg" style={{ backgroundImage: `url(${photo})` }} />}
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ fov: 40, near: 0.05, far: 60, position: [1, 1.6, 4.5] }}
      onPointerMissed={() => select(useStore.getState().selected.column, null)}
    >
      {!photoMode && <color attach="background" args={['#f6f6f4']} />}
      <hemisphereLight args={['#ffffff', '#e2e1dd', 1.25]} />
      <ambientLight intensity={0.35} />
      <directionalLight
        position={[2.5, 4.5, 4]}
        intensity={1.6}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-1}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-3, 2, 3]} intensity={0.45} />
      {photoMode ? <ShadowFloor /> : <Room />}
      <Furniture />
      {!photoMode && <LabelProjector />}
      <Capturer photo={photoMode ? photo : null} />
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        minDistance={0.8}
        maxDistance={15}
        maxPolarAngle={Math.PI / 2 - 0.02}
        minAzimuthAngle={photoMode ? -Infinity : -Math.PI / 2.2}
        maxAzimuthAngle={photoMode ? Infinity : Math.PI / 2.2}
      />
      <CameraRig controls={controls} />
    </Canvas>
    {!photoMode && <LabelOverlay />}
    </>
  );
}
