/**
 * Écran du monde : chaque page d'étape, puis celle du boss, capturée sur
 * ordinateur et sur téléphone, avec l'état des cartes et le débordement.
 *
 *   node scripts/e2e/world.mjs [--progress=fresh|<niveau>|all] [--viewport=desk|phone|both]
 *
 * `--progress=neck-5` : tous les niveaux avant `neck-5` maîtrisés ; `all` : le
 * monde entier, boss ouvert.
 */
import { loadPlaywright, openPage, overflowOf, parseArgs, progressUntil, shot } from './lib.mjs'

const args = parseArgs()
const progress = progressUntil(args.progress ?? 'fresh')
const viewports = !args.viewport || args.viewport === 'both' ? ['desk', 'phone'] : [args.viewport]

const { chromium } = await loadPlaywright()
const browser = await chromium.launch()
let failed = false
for (const viewport of viewports) {
  const { page, errors } = await openPage(browser, { viewport, progress })
  await page.getByRole('button', { name: 'Jouer' }).click()
  await page.waitForTimeout(400)
  const dots = page.locator('[aria-label="Étapes du monde"] button')
  const pages = await dots.count()
  for (let i = 0; i < pages; i++) {
    await dots.nth(i).click()
    await page.waitForTimeout(400)
    const info = await page.evaluate(() => ({
      page: document.querySelector('[data-slot=world-page]')?.dataset.page,
      cards: [...document.querySelectorAll('[data-slot=level-card]')]
        .map((c) => `${c.dataset.level}:${c.dataset.status}`)
        .join(' '),
    }))
    const path = await shot(page, `world-${viewport}-${i}-${info.page}`)
    console.log(`${viewport} · ${info.page} · débordement ${await overflowOf(page)} px`)
    if (info.cards) console.log(`  ${info.cards}`)
    console.log(`  ${path}`)
  }
  if (errors.length) {
    failed = true
    console.log('Erreurs :', errors)
  }
  await page.close()
}
await browser.close()
process.exit(failed ? 1 : 0)
