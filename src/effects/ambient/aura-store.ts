import { useSyncExternalStore } from 'react'

import { createStoredState } from '@/lib/stored-state'
import { COMBO_AURA, COMBO_FIRE_AURA, type ComboAuraConfig } from './combo-aura.config'

/**
 * Réglages de l'aura de combo retouchés dans le lab : gardés dans le
 * navigateur et appliqués partout (lab et jeu), par-dessus `COMBO_AURA` et
 * `COMBO_FIRE_AURA`. Une valeur stockée illisible ou hors bornes retombe sur
 * celle du code.
 */

export type AuraKind = 'combo' | 'fire'

export type AuraTuning = Record<AuraKind, ComboAuraConfig>

export const DEFAULT_AURA_TUNING: AuraTuning = { combo: COMBO_AURA, fire: COMBO_FIRE_AURA }

/** `embers` : réglages « feu » des particules, rangés à part dans le lab. */
type Group = 'glow' | 'particles' | 'embers' | 'root'

/** Un réglage numérique : chemin dans la config (`index` pour les bornes [min, max]). */
export interface AuraField {
  group: Group
  key: string
  index?: 0 | 1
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
  index?: 0 | 1,
): AuraField => ({ group, key, label, min, max, step, index })

export const AURA_FIELDS: readonly AuraField[] = [
  f('glow', 'blurPx', 'Portée du halo (px)', 0, 60, 1),
  f('glow', 'passes', 'Couches de halo', 1, 8, 1),
  f('glow', 'rimWidthPx', 'Épaisseur du liseré (px)', 0, 6, 0.1),
  f('glow', 'pulseHz', 'Respiration (Hz)', 0, 6, 0.05),
  f('glow', 'pulseDepth', 'Amplitude de respiration', 0, 1, 0.01),
  f('glow', 'introBoost', 'Éclat au déclenchement', 0, 4, 0.05),
  f('glow', 'introDecayMs', "Durée de l'éclat (ms)", 50, 1500, 10),
  f('glow', 'fadeInMs', 'Apparition (ms)', 0, 1500, 10),
  f('glow', 'fadeOutMs', 'Extinction (ms)', 0, 2000, 10),
  f('glow', 'endFadeMm', 'Fondu en bout de manche (mm)', 0, 60, 1),
  f('particles', 'ratePerSecond', 'Particules par seconde', 0, 300, 1),
  f('particles', 'max', 'Plafond de particules', 0, 600, 1),
  f('particles', 'burst', 'Gerbe au déclenchement', 0, 300, 1),
  f('particles', 'lifeMs', 'Durée de vie min (ms)', 50, 4000, 10, 0),
  f('particles', 'lifeMs', 'Durée de vie max (ms)', 50, 4000, 10, 1),
  f('particles', 'speedPxPerSecond', 'Vitesse min (px/s)', 0, 300, 1, 0),
  f('particles', 'speedPxPerSecond', 'Vitesse max (px/s)', 0, 300, 1, 1),
  f('particles', 'radiusPx', 'Rayon min (px)', 0.2, 12, 0.1, 0),
  f('particles', 'radiusPx', 'Rayon max (px)', 0.2, 12, 0.1, 1),
  f('particles', 'drift', 'Glissement le long du bord', 0, 1, 0.01),
  f('particles', 'drag', 'Freinage', 0, 5, 0.05),
  f('particles', 'sparkRatio', "Part d'étincelles", 0, 1, 0.01),
  f('particles', 'lift', 'Poussée vers le haut (px/s²)', 0, 600, 5),
  f('embers', 'turbulence', 'Turbulence (px/s²)', 0, 600, 5),
  f('embers', 'flicker', 'Scintillement', 0, 1, 0.01),
  f('embers', 'cooling', 'Refroidissement', 0, 1, 0.01),
  f('embers', 'streak', 'Étirement des étincelles', 0, 4, 0.05),
  f('embers', 'bokehRatio', 'Part de braises floues', 0, 0.6, 0.01),
  f('embers', 'bokehSize', 'Taille des braises floues (× rayon)', 1, 8, 0.1),
  f('embers', 'bokehOpacity', 'Opacité des braises floues', 0, 1, 0.01),
  f('root', 'bleedPx', 'Marge de débordement (px)', 0, 200, 1),
]

export const AURA_COLOR_KEYS = ['glow', 'rim', 'particle', 'spark', 'cool'] as const

export const AURA_COLOR_NAMES: Record<(typeof AURA_COLOR_KEYS)[number], string> = {
  glow: 'Halo',
  rim: 'Liseré',
  particle: 'Particules',
  spark: 'Étincelles (braise chaude)',
  cool: 'Braise refroidie',
}

/** Couleur acceptée : hexadécimale, ou expression CSS simple (`var(--…)`, `oklch(…)`). */
const COLOR = /^(#[0-9a-f]{3,8}|[a-z-]+\([^;{}]{0,60}\))$/i

type Bag = Record<string, unknown>
const bag = (v: unknown): Bag => (typeof v === 'object' && v !== null ? (v as Bag) : {})

/** Groupe de la config où vit le réglage (`embers` est rangé dans `particles`). */
const slot = (group: Group): 'glow' | 'particles' | 'root' =>
  group === 'embers' ? 'particles' : group

export function readField(config: ComboAuraConfig, field: AuraField): number {
  const where = slot(field.group)
  const host = (where === 'root' ? config : config[where]) as unknown as Bag
  const value = host[field.key]
  return field.index === undefined ? (value as number) : (value as number[])[field.index]
}

/** Copie de `config` avec un réglage changé (les bornes [min, max] restent ordonnées). */
export function writeField(
  config: ComboAuraConfig,
  field: AuraField,
  value: number,
): ComboAuraConfig {
  const v = Math.min(field.max, Math.max(field.min, value))
  const where = slot(field.group)
  if (where === 'root') return { ...config, [field.key]: v }
  const group = { ...(config[where] as unknown as Bag) }
  if (field.index === undefined) group[field.key] = v
  else {
    const pair = [...(group[field.key] as [number, number])] as [number, number]
    pair[field.index] = v
    if (pair[0] > pair[1]) pair[1 - field.index] = v
    group[field.key] = pair
  }
  return { ...config, [where]: group }
}

function sanitizeAura(raw: unknown, fallback: ComboAuraConfig): ComboAuraConfig {
  const r = bag(raw)
  let out: ComboAuraConfig = { ...fallback, colors: { ...fallback.colors } }
  for (const field of AURA_FIELDS) {
    const where = slot(field.group)
    const host = where === 'root' ? r : bag(r[where])
    const value = field.index === undefined ? host[field.key] : bag(host[field.key])[field.index]
    if (typeof value === 'number' && Number.isFinite(value)) out = writeField(out, field, value)
  }
  const colors = bag(r.colors)
  for (const key of AURA_COLOR_KEYS) {
    const c = colors[key]
    if (typeof c === 'string' && COLOR.test(c.trim())) out.colors[key] = c.trim()
  }
  return out
}

export function sanitizeAuraTuning(raw: unknown): AuraTuning {
  const r = bag(raw)
  return {
    combo: sanitizeAura(r.combo, COMBO_AURA),
    fire: sanitizeAura(r.fire, COMBO_FIRE_AURA),
  }
}

const store = createStoredState<AuraTuning>(
  'fretslayer.aura-tuning',
  (raw) => (raw === null ? DEFAULT_AURA_TUNING : sanitizeAuraTuning(JSON.parse(raw))),
  DEFAULT_AURA_TUNING,
)

export function setAuraTuning(kind: AuraKind, config: ComboAuraConfig): void {
  store.update((all) => ({ ...all, [kind]: sanitizeAura(config, DEFAULT_AURA_TUNING[kind]) }))
}

export function replaceAuraTuning(raw: unknown): void {
  store.update(() => sanitizeAuraTuning(raw))
}

export function resetAuraTuning(kind?: AuraKind): void {
  store.update((all) =>
    kind ? { ...all, [kind]: DEFAULT_AURA_TUNING[kind] } : DEFAULT_AURA_TUNING,
  )
}

/** Réglages de l'aura en vigueur (ceux du code, retouchés dans le lab le cas échéant). */
export function useAuraTuning(): AuraTuning {
  return useSyncExternalStore(store.subscribe, store.read, () => DEFAULT_AURA_TUNING)
}
