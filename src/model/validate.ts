import type { Config } from './types';
import { LIMITS } from './catalog';
import { interiorWidth, outer } from './layout';

export interface Issue {
  level: 'erreur' | 'conseil';
  message: string;
  column?: number;
  zone?: number;
}

/** Règles de fabrication et conseils d'usage, affichés en direct au client. */
export function validate(c: Config): Issue[] {
  const issues: Issue[] = [];
  const o = outer(c);
  if (interiorWidth(c) < c.columns.length * LIMITS.columnWidth.min) {
    issues.push({ level: 'erreur', message: 'Trop de colonnes pour cette largeur : retirez-en une.' });
  }
  if (c.depth > c.niche.depth) {
    issues.push({ level: 'erreur', message: 'Le meuble est plus profond que la niche.' });
  }

  c.columns.forEach((col, ci) => {
    const n = ci + 1;
    if (col.width < LIMITS.columnWidth.min) {
      issues.push({ level: 'erreur', column: ci, message: `Colonne ${n} : largeur trop faible (${col.width} mm).` });
    }
    if (col.width > LIMITS.columnWidth.max) {
      issues.push({ level: 'erreur', column: ci, message: `Colonne ${n} : largeur maxi ${LIMITS.columnWidth.max} mm. Ajoutez une colonne.` });
    } else if (col.width > LIMITS.shelfSpan) {
      issues.push({ level: 'conseil', column: ci, message: `Colonne ${n} : au-delà de ${LIMITS.shelfSpan} mm, les étagères risquent de fléchir.` });
    }
    if (col.door === 'double' && col.width < 500) {
      issues.push({ level: 'conseil', column: ci, message: `Colonne ${n} : une porte simple suffit sous 500 mm.` });
    }
    if (col.door !== 'aucune' && col.door !== 'double' && col.width > 650) {
      issues.push({ level: 'conseil', column: ci, message: `Colonne ${n} : porte large, préférez une double porte.` });
    }

    let y = c.plinth + c.thickness;
    col.zones.forEach((z, zi) => {
      const where = `Colonne ${n}, zone ${zi + 1}`;
      if (z.height < LIMITS.zoneHeight.min) {
        issues.push({ level: 'erreur', column: ci, zone: zi, message: `${where} : hauteur trop faible (${z.height} mm).` });
      }
      if (z.kind === 'penderie') {
        if (z.height < LIMITS.hangingShort) {
          issues.push({ level: 'conseil', column: ci, zone: zi, message: `${where} : moins de ${LIMITS.hangingShort} mm, seuls les vêtements courts tiendront.` });
        }
        if (o.depth < LIMITS.hangingDepth) {
          issues.push({ level: 'conseil', column: ci, zone: zi, message: `${where} : profondeur < ${LIMITS.hangingDepth} mm, les cintres frotteront.` });
        }
      }
      if (z.kind === 'tiroirs') {
        const h = z.height / Math.max(1, z.drawers);
        if (h < LIMITS.drawerHeight.min || h > LIMITS.drawerHeight.max) {
          issues.push({ level: 'erreur', column: ci, zone: zi, message: `${where} : façades de ${Math.round(h)} mm (entre ${LIMITS.drawerHeight.min} et ${LIMITS.drawerHeight.max} mm).` });
        }
        if (y + z.height > 1400) {
          issues.push({ level: 'conseil', column: ci, zone: zi, message: `${where} : tiroirs placés haut, peu pratiques au-dessus de 1,40 m.` });
        }
      }
      if (z.kind === 'etageres' && z.shelves > 0) {
        const pitch = (z.height - z.shelves * c.thickness) / (z.shelves + 1);
        if (pitch < 150) {
          issues.push({ level: 'conseil', column: ci, zone: zi, message: `${where} : étagères très rapprochées (${Math.round(pitch)} mm).` });
        }
      }
      y += z.height + c.thickness;
    });
  });
  return issues;
}
