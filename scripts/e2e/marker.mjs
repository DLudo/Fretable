/**
 * Apparition du repère sur le manche, image par image : son échelle depuis
 * son premier instant à l'écran (dépassement, temps de pose).
 *
 *   node scripts/e2e/marker.mjs
 */
import { loadPlaywright, openLevel, openPage, progressUntil } from './lib.mjs'

const { chromium } = await loadPlaywright()
const browser = await chromium.launch()
const { page, errors } = await openPage(browser, { progress: progressUntil('fresh') })
await openLevel(page, 'string-0')

// Échantillonne l'échelle du repère à chaque image, dès qu'il paraît.
const samples = page.evaluate(
  () =>
    new Promise((resolve) => {
      const out = []
      let first = null
      const tick = (now) => {
        const marker = document.querySelector('[data-slot=fretboard-marker]')
        if (marker) {
          first ??= now
          const transform = getComputedStyle(marker).transform
          const scale = transform === 'none' ? 1 : new DOMMatrix(transform).a
          out.push([Math.round(now - first), +scale.toFixed(3)])
        }
        if (first !== null && now - first > 400) return resolve(out)
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }),
)
await page.keyboard.press('Enter')
const frames = await samples
console.log('Échelle (ms, échelle) :', JSON.stringify(frames.slice(0, 16)))
console.log(
  'Maximum :',
  Math.max(...frames.map(([, scale]) => scale)),
  '· posé à 1 dès',
  frames.find(([t, scale]) => t > 60 && Math.abs(scale - 1) < 0.002)?.[0],
  'ms',
)
if (errors.length) console.log('Erreurs :', errors)
await browser.close()
process.exit(errors.length ? 1 : 0)
