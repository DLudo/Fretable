import { createNeckLayout } from '@/game/fretboard/geometry'

/**
 * Manche du Learning basics : celui du jeu, avec la place de jouer les cordes
 * à vide, à gauche du sillet (voir `NeckLayoutOptions.openStrings`).
 */
export const TRAINING_LAYOUT = createNeckLayout({ openStrings: true })
