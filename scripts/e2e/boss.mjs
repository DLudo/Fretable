/**
 * Boss final : un automate joue chaque note quand son fantôme touche sa cible,
 * tient les notes tenues tout en jouant les suivantes, et peut en lâcher une
 * exprès. Captures d'une note tenue à l'approche et en plein maintien.
 *
 *   node scripts/e2e/boss.mjs [--seconds=40] [--drop=2] [--viewport=desk|phone]
 *
 * `--drop=2` : la deuxième note tenue est lâchée au bout d'une seconde.
 */
import { keyOf, loadPlaywright, openPage, parseArgs, shot, textOf } from './lib.mjs'

const args = parseArgs()
const seconds = Number(args.seconds ?? 40)
const dropRank = Number(args.drop ?? 0)
const viewport = args.viewport ?? 'desk'
const OPEN_STRINGS = [40, 45, 50, 55, 59, 64]

const { chromium } = await loadPlaywright()
const browser = await chromium.launch()
const { page, errors } = await openPage(browser, { viewport, path: '?boss' })
await page.waitForTimeout(500)
await page.keyboard.press('Enter')

/** Notes du boss à l'écran : case, note tenue, et distance du fantôme à sa cible (px). */
const readNotes = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-slot=boss-note]')].map((g) => {
      const target = g.querySelector('[data-slot=boss-target]')
      const ghost = g.querySelector('[data-slot=boss-ghost] circle:nth-child(2)')
      return {
        key: `${g.dataset.string}:${g.dataset.fret}:${target?.getAttribute('cy')}`,
        current: g.hasAttribute('data-current'),
        string: +g.dataset.string,
        fret: +g.dataset.fret,
        hold: g.dataset.hold ?? null,
        gap: ghost && target ? +ghost.getAttribute('cy') - +target.getAttribute('cy') : null,
      }
    }),
  )

const played = new Set()
const outcomes = new Map()
let holding = null
let holds = 0
let shotApproach = false
let shotHolding = false
const start = Date.now()
while (Date.now() - start < seconds * 1000) {
  const notes = await readNotes()
  for (const n of notes) {
    if (n.hold === 'held' || n.hold === 'dropped') outcomes.set(n.key, n.hold)
  }
  if (!shotApproach && notes.some((n) => n.hold === 'pending' && n.gap > 60 && n.gap < 260)) {
    console.log(await shot(page, `boss-${viewport}-hold-approach`))
    shotApproach = true
  }
  const current = notes.find((n) => n.current)
  // Le fantôme monte vers sa cible : on frappe quand il la touche.
  if (current && current.gap !== null && current.gap <= 4 && !played.has(current.key)) {
    played.add(current.key)
    const { key, shift } = keyOf((OPEN_STRINGS[current.string] + current.fret) % 12)
    if (current.hold === 'pending') {
      holds++
      await page.keyboard.down(key)
      holding = { key, since: Date.now(), drop: holds === dropRank }
    } else {
      await page.keyboard.press(shift ? `Shift+${key.toUpperCase()}` : key)
    }
  }
  if (holding) {
    const heldFor = Date.now() - holding.since
    if (!shotHolding && !holding.drop && heldFor > 1500) {
      console.log(await shot(page, `boss-${viewport}-hold-burning`))
      shotHolding = true
    }
    if (heldFor > (holding.drop ? 1000 : 4300)) {
      await page.keyboard.up(holding.key)
      holding = null
    }
  }
  await page.waitForTimeout(8)
}
console.log(`Notes tenues : ${holds} · issues : ${[...outcomes.values()].join(', ') || '—'}`)
console.log('Bandeau :', await textOf(page, '[data-slot=boss-hud]'))
if (errors.length) console.log('Erreurs :', errors)
await browser.close()
process.exit(errors.length ? 1 : 0)
