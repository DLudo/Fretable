import { useSyncExternalStore } from 'react'

import { createStoredState } from '@/lib/stored-state'
import { VORTEX_ORB, type VortexOrbConfig } from './orb.config'

/**
 * Réglages de l'orbe retouchés dans le lab, gardés dans le navigateur par-dessus
 * `VORTEX_ORB`. Une valeur stockée illisible ou hors bornes retombe sur celle du
 * code. Le jeu ne les lit pas : l'orbe n'existe encore que dans le lab.
 */

type Group = 'vortex' | 'particles' | 'motion'

export interface OrbField {
  group: Group
  key: string
  label: string
  min: number
  max: number
  step: number
}

const f = (
  group: Group,
  key: string,
  label: string,
  min: number,
  max: number,
  step: number,
): OrbField => ({ group, key, label, min, max, step })

export const ORB_FIELDS: readonly OrbField[] = [
  f('vortex', 'size', 'Rayon (× rayon de la note)', 2, 6, 0.05),
  f('vortex', 'spin', 'Rotation (tours/s)', -1.5, 1.5, 0.01),
  f('vortex', 'twist', 'Torsion des bras', 0, 12, 0.1),
  f('vortex', 'arms', 'Bras', 1, 7, 1),
  f('vortex', 'sharpness', 'Finesse des bras', 0.5, 8, 0.1),
  f('vortex', 'warp', 'Déformation', 0, 1.6, 0.01),
  f('vortex', 'detail', 'Finesse des volutes', 0.5, 6, 0.05),
  f('vortex', 'flow', 'Courant de matière', 0, 3, 0.01),
  f('vortex', 'intensity', 'Éclat', 0, 3, 0.01),
  f('vortex', 'veil', 'Voile sombre', 0, 1, 0.01),
  f('vortex', 'rim', 'Liseré de la note', 0, 2, 0.01),
  f('vortex', 'shell', "Coque de l'orbe", 0, 1.5, 0.01),
  f('vortex', 'glow', 'Halo diffus', 0, 1.5, 0.01),
  f('vortex', 'lens', 'Déformation du manche', 0, 1.5, 0.01),
  f('vortex', 'sigil', 'Cercle de sort', 0, 1.5, 0.01),
  f('vortex', 'pulseHz', 'Respiration (Hz)', 0, 4, 0.05),
  f('vortex', 'pulseDepth', 'Amplitude de respiration', 0, 0.8, 0.01),
  f('particles', 'count', 'Particules', 0, 96, 1),
  f('particles', 'speed', 'Vitesse', 0.1, 3, 0.01),
  f('particles', 'size', 'Taille (px au bureau)', 0.5, 6, 0.05),
  f('particles', 'trail', 'Traînées', 0, 1, 0.01),
  f('particles', 'inflow', 'Part aspirée vers la note', 0, 1, 0.01),
  f('particles', 'tilt', 'Inclinaison des orbites (°)', 0, 85, 1),
  f('motion', 'appearMs', 'Apparition (ms)', 0, 1500, 10),
  f('motion', 'vanishMs', 'Implosion (ms)', 0, 1000, 10),
]

export const ORB_COLOR_KEYS = ['deep', 'mid', 'light', 'veil'] as const

export const ORB_COLOR_NAMES: Record<(typeof ORB_COLOR_KEYS)[number], string> = {
  deep: 'Fond du tourbillon',
  mid: 'Bras',
  light: 'Crêtes et liseré',
  veil: 'Voile sombre',
}

/** Couleur acceptée : hexadécimale, ou expression CSS simple (`var(--…)`, `oklch(…)`). */
const COLOR = /^(#[0-9a-f]{3,8}|[a-z-]+\([^;{}]{0,60}\))$/i

type Bag = Record<string, unknown>
const bag = (v: unknown): Bag => (typeof v === 'object' && v !== null ? (v as Bag) : {})

export function readOrbField(config: VortexOrbConfig, field: OrbField): number {
  return (config[field.group] as unknown as Bag)[field.key] as number
}

/** Copie de `config` avec un réglage changé, borné (et arrondi au pas pour les entiers). */
export function writeOrbField(
  config: VortexOrbConfig,
  field: OrbField,
  value: number,
): VortexOrbConfig {
  let v = Math.min(field.max, Math.max(field.min, value))
  if (field.step >= 1) v = Math.round(v)
  return { ...config, [field.group]: { ...config[field.group], [field.key]: v } }
}

export function sanitizeOrb(raw: unknown): VortexOrbConfig {
  const r = bag(raw)
  let out: VortexOrbConfig = { ...VORTEX_ORB, colors: { ...VORTEX_ORB.colors } }
  for (const field of ORB_FIELDS) {
    const value = bag(r[field.group])[field.key]
    if (typeof value === 'number' && Number.isFinite(value)) out = writeOrbField(out, field, value)
  }
  const colors = bag(r.colors)
  for (const key of ORB_COLOR_KEYS) {
    const c = colors[key]
    if (typeof c === 'string' && COLOR.test(c.trim())) out.colors[key] = c.trim()
  }
  return out
}

const store = createStoredState<VortexOrbConfig>(
  'fretslayer.orb-tuning',
  (raw) => (raw === null ? VORTEX_ORB : sanitizeOrb(JSON.parse(raw))),
  VORTEX_ORB,
)

export function setOrbTuning(config: VortexOrbConfig): void {
  store.update(() => sanitizeOrb(config))
}

export function resetOrbTuning(): void {
  store.update(() => VORTEX_ORB)
}

/** Réglages de l'orbe en vigueur (ceux du code, retouchés dans le lab le cas échéant). */
export function useOrbTuning(): VortexOrbConfig {
  return useSyncExternalStore(store.subscribe, store.read, () => VORTEX_ORB)
}

/** Réglages au format du code, prêts à coller dans `orb.config.ts`. */
export function orbAsCode(config: VortexOrbConfig): string {
  const body = JSON.stringify(config, null, 2)
    .replace(/"([a-zA-Z]+)":/g, '$1:')
    .replace(/"/g, "'")
  return `export const VORTEX_ORB: VortexOrbConfig = ${body}\n`
}
