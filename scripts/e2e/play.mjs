/**
 * Joue une partie classique d'un niveau du monde, jusqu'à son écran de fin,
 * avec un automate qui lit la note sur le manche et la joue au clavier.
 *
 *   node scripts/e2e/play.mjs <niveau> [--viewport=desk|phone] [--reaction=400]
 *     [--wrong=0,3] [--skip=2] [--armed=lamps,partition] [--coins=0]
 *
 * <niveau> : un identifiant de `WORLD_ORDER` (string-0, position-2, neck-5…) ;
 * les niveaux d'avant sont marqués maîtrisés. `--wrong` et `--skip` : rangs des
 * notes (à partir de 0) à jouer faux, ou à laisser sans réponse (anneau,
 * métronome). `--armed` : consommables activés pour la partie.
 *
 * Affiche l'écran de départ (règles comprises), l'écran de fin, le dernier
 * crédit de pièces et l'étoile retenue ; captures dans `SHOTS_DIR`.
 */
import {
  loadPlaywright,
  openLevel,
  openPage,
  overflowOf,
  parseArgs,
  playGame,
  progressUntil,
  shot,
  textOf,
} from './lib.mjs'

const args = parseArgs()
const levelId = args._[0]
if (!levelId) {
  console.error('Usage : node scripts/e2e/play.mjs <niveau> [options] (voir l’en-tête du script)')
  process.exit(2)
}
const list = (value) =>
  typeof value === 'string' ? value.split(',').filter(Boolean) : []
const wrong = new Set(list(args.wrong).map(Number))
const skip = new Set(list(args.skip).map(Number))
const viewport = args.viewport ?? 'desk'

const { chromium } = await loadPlaywright()
const browser = await chromium.launch()
const { page, errors } = await openPage(browser, {
  viewport,
  progress: progressUntil(levelId),
  coins: args.coins === undefined ? undefined : Number(args.coins),
  armed: list(args.armed),
})
await openLevel(page, levelId)
console.log('Départ :', await textOf(page, '[data-slot=level-overlay-panel]'))
console.log('Débordement :', await overflowOf(page), 'px')
console.log(await shot(page, `play-${levelId}-${viewport}-ready`))

await page.keyboard.press('Enter')
// Décompte 3, 2, 1 avant la première note.
await page.waitForTimeout(3500)
const seen = await playGame(page, {
  reactionMs: Number(args.reaction ?? 400),
  wrong: (i) => wrong.has(i),
  skip: (i) => skip.has(i),
})
// La conversion des pièces se joue après l'apparition de l'écran de fin.
await page.waitForTimeout(4000)
console.log(`Notes vues : ${seen}`)
console.log('Fin :', await textOf(page, '[data-slot=level-overlay-panel]'))
const storage = await page.evaluate(() => ({
  receipt: JSON.parse(localStorage.getItem('fretable.coins.v1') ?? 'null')?.receipts?.at(-1)?.reward,
  progress: JSON.parse(localStorage.getItem('fretable.progress.v1') ?? 'null')?.games,
}))
console.log('Crédit :', JSON.stringify(storage.receipt ?? null))
console.log('Étoiles retenues :', storage.progress?.[`${levelId}#0`] ?? '—')
console.log(await shot(page, `play-${levelId}-${viewport}-end`))
if (errors.length) console.log('Erreurs :', errors)
await browser.close()
process.exit(errors.length ? 1 : 0)
