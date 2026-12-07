import type { AuraKind, AuraTuning } from '@/effects/ambient'

const CONST_NAMES: Record<AuraKind, string> = { combo: 'COMBO_AURA', fire: 'COMBO_FIRE_AURA' }

/** Réglages au format du code, prêts à coller dans `combo-aura.config.ts`. */
export function auraAsCode(tuning: AuraTuning): string {
  return (Object.keys(CONST_NAMES) as AuraKind[])
    .map((kind) => {
      const body = JSON.stringify(tuning[kind], null, 2)
        .replace(/"([a-zA-Z]+)":/g, '$1:')
        .replace(/"/g, "'")
      return `export const ${CONST_NAMES[kind]}: ComboAuraConfig = ${body}\n`
    })
    .join('\n')
}
