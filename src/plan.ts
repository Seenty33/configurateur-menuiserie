import type { Config } from './model/types';
import { outer } from './model/layout';
import { ZONE_LABELS } from './model/catalog';

/**
 * Plan de façade coté du meuble (vue intérieure, portes ouvertes), dessiné en
 * canvas : envoyé à l'IA pour qu'elle respecte l'agencement et les proportions.
 */
export function drawPlan(c: Config, maxSide = 1024): string {
  const o = outer(c);
  const t = c.thickness;
  const margin = { left: 120, right: 60, top: 140, bottom: 120 };
  const scale = Math.min((maxSide - margin.left - margin.right) / o.width, (maxSide - margin.top - margin.bottom) / o.height);
  const W = Math.max(256, Math.round(o.width * scale + margin.left + margin.right));
  const H = Math.max(256, Math.round(o.height * scale + margin.top + margin.bottom));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);

  // Repère : x depuis la gauche du meuble, y depuis le sol (vers le haut).
  const X = (mm: number) => margin.left + mm * scale;
  const Y = (mm: number) => margin.top + (o.height - mm) * scale;
  const rect = (x: number, y: number, w: number, h: number, fill: string) => {
    g.fillStyle = fill;
    g.fillRect(X(x), Y(y + h), w * scale, h * scale);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, width = 1.5, color = '#111') => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(X(x1), Y(y1));
    g.lineTo(X(x2), Y(y2));
    g.stroke();
  };
  const text = (s: string, px: number, py: number, size = 18, align: CanvasTextAlign = 'center', color = '#111') => {
    g.fillStyle = color;
    g.font = `500 ${size}px Inter, Arial, sans-serif`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(s, px, py);
  };

  g.font = '600 22px Inter, Arial, sans-serif';
  text('Plan de façade (intérieur, portes ouvertes) — cotes en mm', W / 2, 34, 22);
  text(`Profondeur ${o.depth} mm`, W / 2, 62, 16, 'center', '#555');

  // Caisson
  rect(0, 0, o.width, o.height, '#e8e5df');
  let x = 0;
  rect(x, 0, t, o.height, '#8c8577');
  x += t;
  const colX: { x: number; w: number }[] = [];
  for (const col of c.columns) {
    colX.push({ x, w: col.width });
    rect(x, c.plinth + t, col.width, o.height - c.plinth - 2 * t, '#fbfaf8');
    rect(x, c.plinth, col.width, t, '#8c8577');
    rect(x, o.height - t, col.width, t, '#8c8577');
    if (c.plinth) rect(x, 0, col.width, c.plinth, '#cfc9bd');
    let y = c.plinth + t;
    col.zones.forEach((z, zi) => {
      const top = y + z.height;
      if (z.kind === 'etageres') {
        const pitch = (z.height - z.shelves * t) / (z.shelves + 1);
        for (let s = 0; s < z.shelves; s++) {
          const sy = y + pitch * (s + 1) + t * s;
          rect(x + 2, sy, col.width - 4, t, '#b3aa98');
        }
      } else if (z.kind === 'penderie') {
        line(x + 15, top - 60, x + col.width - 15, top - 60, 4, '#7b818a');
        // cintres stylisés
        for (let k = 1; k <= 4; k++) {
          const hx = x + (col.width * k) / 5;
          line(hx, top - 60, hx, top - 60 - Math.min(z.height * 0.6, 900), 1, '#c6c1b7');
        }
      } else if (z.kind === 'tiroirs') {
        const h = z.height / z.drawers;
        for (let d = 0; d < z.drawers; d++) {
          g.strokeStyle = '#111';
          g.lineWidth = 1.5;
          g.strokeRect(X(x + 6), Y(y + (d + 1) * h - 6), (col.width - 12) * scale, (h - 12) * scale);
          line(x + col.width / 2 - 60, y + (d + 0.75) * h, x + col.width / 2 + 60, y + (d + 0.75) * h, 2.5);
        }
      }
      // Les tiroirs se lisent sur le dessin ; on étiquette les autres zones.
      if (z.kind !== 'tiroirs') {
        const label =
          z.kind === 'etageres' ? (z.shelves ? `${ZONE_LABELS.etageres} ×${z.shelves}` : 'Rangement') : ZONE_LABELS[z.kind];
        text(label, X(x + col.width / 2), Y(y + z.height / 2), 14, 'center', '#444');
      }
      y = top;
      if (zi < col.zones.length - 1) {
        rect(x, y, col.width, t, '#8c8577');
        y += t;
      }
    });
    x += col.width;
    rect(x, 0, t, o.height, '#8c8577');
    x += t;
  }
  g.strokeStyle = '#111';
  g.lineWidth = 2;
  g.strokeRect(X(0), Y(o.height), o.width * scale, o.height * scale);

  // Cotes
  const dimH = (x1: number, x2: number, yPx: number, label: string) => {
    g.strokeStyle = '#111';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(X(x1), yPx);
    g.lineTo(X(x2), yPx);
    for (const xx of [x1, x2]) {
      g.moveTo(X(xx), yPx - 8);
      g.lineTo(X(xx), yPx + 8);
    }
    g.stroke();
    text(label, (X(x1) + X(x2)) / 2, yPx - 14, 16);
  };
  dimH(0, o.width, margin.top - 24, `${o.width}`);
  colX.forEach((cx, i) => {
    dimH(cx.x, cx.x + cx.w, H - margin.bottom + 46, `${cx.w}`);
    const door = c.columns[i].door;
    text(
      door === 'aucune' ? 'ouverte' : door === 'double' ? 'double porte' : `porte ${door}`,
      X(cx.x + cx.w / 2),
      H - margin.bottom + 80,
      14,
      'center',
      '#555',
    );
  });
  // Hauteur
  g.beginPath();
  g.moveTo(margin.left - 40, Y(0));
  g.lineTo(margin.left - 40, Y(o.height));
  g.moveTo(margin.left - 48, Y(0));
  g.lineTo(margin.left - 32, Y(0));
  g.moveTo(margin.left - 48, Y(o.height));
  g.lineTo(margin.left - 32, Y(o.height));
  g.stroke();
  g.save();
  g.translate(margin.left - 62, (Y(0) + Y(o.height)) / 2);
  g.rotate(-Math.PI / 2);
  text(`${o.height}`, 0, 0, 16);
  g.restore();

  return canvas.toDataURL('image/jpeg', 0.9);
}
