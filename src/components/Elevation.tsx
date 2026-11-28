import { useStore } from '../store';
import { outer } from '../model/layout';
import { ZONE_LABELS } from '../model/catalog';
import type { ZoneKind } from '../model/types';

const FILL: Record<ZoneKind, string> = {
  etageres: 'var(--z-shelf)',
  penderie: 'var(--z-hang)',
  tiroirs: 'var(--z-drawer)',
  vide: 'var(--z-empty)',
};

/** Plan de façade 2D cliquable : vue d'ensemble immédiate et sélection précise. */
export function Elevation() {
  const config = useStore((s) => s.config);
  const selected = useStore((s) => s.selected);
  const select = useStore((s) => s.select);
  const o = outer(config);
  const t = config.thickness;
  let x = t;
  return (
    <svg
      className="elevation"
      viewBox={`-20 -20 ${o.width + 40} ${o.height + 40}`}
      role="group"
      aria-label="Plan de façade, cliquez sur une colonne ou une zone"
    >
      <rect x={0} y={0} width={o.width} height={o.height} className="el-frame" />
      {config.columns.map((col, ci) => {
        const cx = x;
        x += col.width + t;
        let y = o.height - config.plinth - t; // repère SVG : y vers le bas
        const colSel = selected.column === ci;
        return (
          <g key={col.id}>
            {col.zones.map((z, zi) => {
              const top = y - z.height;
              const r = (
                <g key={z.id} onClick={() => select(ci, zi)} className="el-zone">
                  <rect
                    x={cx}
                    y={top}
                    width={col.width}
                    height={z.height}
                    fill={FILL[z.kind]}
                    className={colSel && selected.zone === zi ? 'sel' : ''}
                  />
                  {z.kind === 'etageres' &&
                    Array.from({ length: z.shelves }, (_, s) => {
                      const pitch = (z.height - z.shelves * t) / (z.shelves + 1);
                      const sy = top + z.height - pitch * (s + 1) - t * s - t / 2;
                      return <line key={s} x1={cx + 10} x2={cx + col.width - 10} y1={sy} y2={sy} className="el-line" />;
                    })}
                  {z.kind === 'penderie' && (
                    <line x1={cx + 15} x2={cx + col.width - 15} y1={top + 60} y2={top + 60} className="el-rod" />
                  )}
                  {z.kind === 'tiroirs' &&
                    Array.from({ length: z.drawers }, (_, d) => {
                      const h = z.height / z.drawers;
                      return (
                        <g key={d}>
                          <rect x={cx + 12} y={top + d * h + 6} width={col.width - 24} height={h - 12} className="el-drawer" />
                          <line x1={cx + col.width / 2 - 50} x2={cx + col.width / 2 + 50} y1={top + d * h + 30} y2={top + d * h + 30} className="el-line" />
                        </g>
                      );
                    })}
                  <title>{`${ZONE_LABELS[z.kind]} — ${z.height} mm`}</title>
                </g>
              );
              y = top - t;
              return r;
            })}
            {colSel && (
              <rect
                x={cx - 4}
                y={t - 4}
                width={col.width + 8}
                height={o.height - config.plinth - 2 * t + 8}
                className="el-colsel"
                onClick={() => select(ci, null)}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
