// Toutes les cotes sont exprimées en millimètres.

export type FurnitureType = 'dressing' | 'bibliotheque';

/** Contenu d'une zone (compartiment vertical d'une colonne). */
export type ZoneKind = 'etageres' | 'penderie' | 'tiroirs' | 'vide';

export interface Zone {
  id: string;
  kind: ZoneKind;
  /** Hauteur utile intérieure de la zone. */
  height: number;
  /** Si vrai, la hauteur est fixée par l'utilisateur ; sinon elle s'adapte. */
  locked: boolean;
  /** Nombre d'étagères réglables (zones « etageres »). */
  shelves: number;
  /** Nombre de tiroirs (zones « tiroirs »). */
  drawers: number;
}

export type DoorKind = 'aucune' | 'gauche' | 'droite' | 'double';

export interface Column {
  id: string;
  /** Largeur intérieure (entre deux montants). */
  width: number;
  locked: boolean;
  door: DoorKind;
  zones: Zone[];
}

export type HandleKind = 'aucune' | 'barre' | 'bouton' | 'prise-main';

export interface Finishes {
  carcass: string; // id du catalogue
  fronts: string;
  handle: HandleKind;
}

export interface Niche {
  width: number;
  height: number;
  depth: number;
}

export interface Config {
  version: 1;
  name: string;
  type: FurnitureType;
  niche: Niche;
  /** Profondeur du meuble (≤ profondeur de la niche). */
  depth: number;
  /** Jeu de pose latéral et supérieur, comblé par des fileurs. */
  fitGap: number;
  /** Épaisseur des panneaux du caisson. */
  thickness: number;
  /** Hauteur de socle (0 = pas de socle). */
  plinth: number;
  backPanel: boolean;
  finishes: Finishes;
  columns: Column[];
}
