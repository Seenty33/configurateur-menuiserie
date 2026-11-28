import type { Config } from './types';
import type { Quote } from './quote';

/** Cycle de vie d'un projet, de la demande du client à la pose. */
export type Status = 'nouveau' | 'etude' | 'devis' | 'accepte' | 'fabrication' | 'termine' | 'refuse' | 'annule';

export const STATUS: Record<Status, { label: string; tone: 'new' | 'work' | 'wait' | 'ok' | 'off' }> = {
  nouveau: { label: 'Nouveau', tone: 'new' },
  etude: { label: 'En étude', tone: 'work' },
  devis: { label: 'Devis envoyé', tone: 'wait' },
  accepte: { label: 'Accepté', tone: 'ok' },
  fabrication: { label: 'En fabrication', tone: 'work' },
  termine: { label: 'Terminé', tone: 'ok' },
  refuse: { label: 'Refusé', tone: 'off' },
  annule: { label: 'Annulé', tone: 'off' },
};

export const STATUS_ORDER: Status[] = ['nouveau', 'etude', 'devis', 'accepte', 'fabrication', 'termine', 'refuse', 'annule'];

/** Actions possibles depuis chaque statut (la première est l'action principale). */
export const TRANSITIONS: Record<Status, { to: Status; label: string }[]> = {
  nouveau: [{ to: 'etude', label: 'Prendre en charge' }, { to: 'annule', label: 'Annuler' }],
  etude: [{ to: 'devis', label: 'Marquer le devis envoyé' }, { to: 'annule', label: 'Annuler' }],
  devis: [
    { to: 'accepte', label: 'Devis accepté' },
    { to: 'refuse', label: 'Devis refusé' },
    { to: 'etude', label: 'Reprendre le devis' },
  ],
  accepte: [{ to: 'fabrication', label: 'Lancer la fabrication' }, { to: 'annule', label: 'Annuler' }],
  fabrication: [{ to: 'termine', label: 'Marquer terminé' }],
  termine: [],
  refuse: [{ to: 'etude', label: 'Rouvrir' }],
  annule: [{ to: 'etude', label: 'Rouvrir' }],
};

export interface Contact {
  name: string;
  email: string;
  phone: string;
  city: string;
  message: string;
}

export interface HistoryEntry {
  status: Status;
  at: Date;
  by: string;
  note?: string;
}

export interface Note {
  text: string;
  at: Date;
  by: string;
}

export interface Project {
  id: string;
  reference: string;
  ownerUid: string;
  status: Status;
  config: Config;
  contact: Contact;
  createdAt: Date;
  updatedAt: Date;
  history: HistoryEntry[];
  notes: Note[];
  quote?: Quote;
}

/** Référence lisible, ex. « MS-261128-7K3F ». */
export function makeReference(now = new Date()): string {
  const d = now.toISOString().slice(2, 10).replace(/-/g, '');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => alphabet[b % alphabet.length]).join('');
  return `MS-${d}-${rand}`;
}
