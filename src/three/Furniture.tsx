import { useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import * as THREE from 'three';
import { useStore } from '../store';
import { buildModel, type Model, type Motion, type Part } from '../model/geometry';
import type { Config, HandleKind } from '../model/types';
import { darkMetalMaterial, drawerBoxMaterial, finishMaterial, metalMaterial } from './materials';

const S = 0.001; // mm → m

function materialFor(p: Part, c: Config) {
  switch (p.material) {
    case 'carcass':
      return finishMaterial(c.finishes.carcass);
    case 'fronts':
      return finishMaterial(c.finishes.fronts);
    case 'back':
      return finishMaterial(c.finishes.carcass);
    default:
      return drawerBoxMaterial;
  }
}

function Handle({ part, kind }: { part: Part; kind: HandleKind }) {
  const [w, h, d] = part.size;
  const front = d / 2;
  if (kind === 'aucune') return null;
  if (kind === 'prise-main') {
    // Rainure sombre sur le chant haut (tiroir) ou vertical côté ouverture (porte)
    const isDoor = part.motion?.kind === 'door';
    const size: [number, number, number] = isDoor ? [8, Math.min(400, h * 0.3), 4] : [Math.min(300, w * 0.5), 8, 4];
    const pos: [number, number, number] = isDoor
      ? [(part.motion as Extract<Motion, { kind: 'door' }>).hinge === 'left' ? w / 2 - 20 : -w / 2 + 20, 0, front]
      : [0, h / 2 - 10, front];
    return (
      <mesh position={pos.map((v) => v * S) as [number, number, number]} material={darkMetalMaterial}>
        <boxGeometry args={size.map((v) => v * S) as [number, number, number]} />
      </mesh>
    );
  }
  const isDoor = part.motion?.kind === 'door';
  const hinge = isDoor ? (part.motion as Extract<Motion, { kind: 'door' }>).hinge : 'left';
  const x = isDoor ? (hinge === 'left' ? w / 2 - 50 : -w / 2 + 50) : 0;
  const y = isDoor ? 0 : h * 0.15;
  if (kind === 'bouton') {
    return (
      <mesh position={[x * S, y * S, (front + 12) * S]} rotation={[Math.PI / 2, 0, 0]} material={metalMaterial}>
        <cylinderGeometry args={[0.012, 0.012, 0.024, 24]} />
      </mesh>
    );
  }
  // Barre : verticale sur porte, horizontale sur tiroir
  const len = isDoor ? Math.min(320, h * 0.25) : Math.min(260, w * 0.45);
  return (
    <mesh
      position={[x * S, y * S, (front + 18) * S]}
      rotation={isDoor ? [0, 0, 0] : [0, 0, Math.PI / 2]}
      material={metalMaterial}
    >
      <cylinderGeometry args={[0.006, 0.006, len * S, 16]} />
    </mesh>
  );
}

function PartMesh({ part, config, onPick }: { part: Part; config: Config; onPick: (e: ThreeEvent<MouseEvent>, p: Part) => void }) {
  const mat = materialFor(part, config);
  const size = part.size.map((v) => v * S) as [number, number, number];
  return (
    <group position={part.pos.map((v) => v * S) as [number, number, number]}>
      <mesh castShadow receiveShadow material={mat} onClick={(e) => onPick(e, part)}>
        <boxGeometry args={size} />
        <Edges threshold={15} color="#000000" lineWidth={0.6} transparent opacity={0.1} />
      </mesh>
      {part.handle && <Handle part={part} kind={config.finishes.handle} />}
    </group>
  );
}

/** Groupe animé : rotation autour des charnières pour une porte, translation pour un tiroir. */
function MovingGroup({ motion, open, children }: { motion: Motion; open: boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const progress = useRef(0);
  useFrame((_, dt) => {
    const target = open ? 1 : 0;
    progress.current += (target - progress.current) * Math.min(1, dt * 5);
    const g = ref.current;
    if (!g) return;
    if (motion.kind === 'door') {
      const sign = motion.hinge === 'left' ? -1 : 1;
      g.rotation.y = sign * progress.current * THREE.MathUtils.degToRad(100);
    } else {
      g.position.z = progress.current * motion.travel * S;
    }
  });
  if (motion.kind === 'door') {
    const p = motion.pivot.map((v) => v * S) as [number, number, number];
    return (
      <group position={p}>
        <group ref={ref}>
          <group position={[-p[0], -p[1], -p[2]]}>{children}</group>
        </group>
      </group>
    );
  }
  return <group ref={ref}>{children}</group>;
}

function SelectionBox({ model, config }: { model: Model; config: Config }) {
  const { column, zone } = useStore((s) => s.selected);
  const col = model.columns[column];
  if (!col) return null;
  const D = model.outer.depth;
  const box =
    zone !== null && col.zones[zone]
      ? { y: col.zones[zone].y, h: col.zones[zone].height }
      : { y: config.plinth + config.thickness, h: model.outer.height - config.plinth - 2 * config.thickness };
  return (
    <mesh position={[(col.x + col.width / 2) * S, (box.y + box.h / 2) * S, (D / 2 + 1) * S]} raycast={() => null}>
      <boxGeometry args={[(col.width - 4) * S, (box.h - 4) * S, (D - 10) * S]} />
      <meshBasicMaterial color="#2b59ff" transparent opacity={0.08} depthWrite={false} />
      <Edges color="#2b59ff" lineWidth={2} />
    </mesh>
  );
}

export function Furniture() {
  const config = useStore((s) => s.config);
  const doorView = useStore((s) => s.doorView);
  const select = useStore((s) => s.select);
  const setStep = useStore((s) => s.setStep);
  const step = useStore((s) => s.step);
  const selected = useStore((s) => s.selected);
  const model = useMemo(() => buildModel(config), [config]);

  const { fixed, groups } = useMemo(() => {
    const fixed: Part[] = [];
    const groups = new Map<string, { motion: Motion; parts: Part[] }>();
    for (const p of model.parts) {
      if (!p.motion) fixed.push(p);
      else {
        const g = groups.get(p.motion.id) ?? { motion: p.motion, parts: [] };
        g.parts.push(p);
        groups.set(p.motion.id, g);
      }
    }
    return { fixed, groups: [...groups.values()] };
  }, [model]);

  const onPick = (e: ThreeEvent<MouseEvent>, p: Part) => {
    // En mode photo, on aligne le meuble : un clic ne doit pas changer d'étape.
    if (p.column === undefined || step === 'visuel') return;
    e.stopPropagation();
    select(p.column, p.motion?.kind === 'door' ? null : (p.zone ?? null));
    if (step !== 'agencement') setStep('agencement');
  };

  const open = doorView === 'ouvertes';

  return (
    <group position={[(-config.niche.width / 2 + config.fitGap) * S, 0, 0]}>
      {fixed.map((p, i) => (
        <PartMesh key={i} part={p} config={config} onPick={onPick} />
      ))}
      {groups.map(({ motion, parts }) => {
        if (motion.kind === 'door' && doorView === 'masquees') return null;
        // Les tiroirs de la zone sélectionnée s'ouvrent pour montrer leur contenu
        const first = parts[0];
        const isOpen =
          motion.kind === 'door'
            ? open
            : step === 'agencement' && selected.column === first.column && selected.zone === first.zone;
        return (
          <MovingGroup key={motion.id} motion={motion} open={isOpen}>
            {parts.map((p, i) => (
              <PartMesh key={i} part={p} config={config} onPick={onPick} />
            ))}
          </MovingGroup>
        );
      })}
      {model.rods.map((r, i) => (
        <mesh key={`rod-${i}`} position={r.pos.map((v) => v * S) as [number, number, number]} rotation={[0, 0, Math.PI / 2]} material={metalMaterial} castShadow>
          <cylinderGeometry args={[0.012, 0.012, r.length * S, 20]} />
        </mesh>
      ))}
      {step === 'agencement' && <SelectionBox model={model} config={config} />}
    </group>
  );
}
