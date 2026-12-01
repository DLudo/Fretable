/**
 * Outils communs des scripts de vérification (Playwright) : navigateur, état
 * de départ du jeu (localStorage), navigation dans le monde, lecture de la note
 * demandée et petit automate de partie.
 *
 * Le serveur de développement doit tourner : `npx vite --port 5170 --strictPort`.
 * Voir `scripts/e2e/README.md`.
 */
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BASE_URL = process.env.BASE_URL ?? 'http://localhost:5170/'
export const SHOTS_DIR =
  process.env.SHOTS_DIR ?? join(dirname(fileURLToPath(import.meta.url)), 'shots')

/** Ordinateur, et téléphone tenu à l'horizontale (le format le plus serré). */
export const VIEWPORTS = {
  desk: { width: 1280, height: 800 },
  phone: { width: 844, height: 390 },
}

/**
 * Playwright : celui du projet s'il est installé, sinon celui désigné par
 * `PLAYWRIGHT_MODULE`, sinon celui préinstallé dans les sessions cloud.
 */
export async function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    'playwright',
    '/opt/node22/lib/node_modules/playwright/index.mjs',
  ]
  for (const spec of candidates) {
    if (!spec) continue
    try {
      return await import(spec)
    } catch {
      // Essayer le suivant.
    }
  }
  throw new Error(
    'Playwright introuvable : `npm i -D playwright`, ou PLAYWRIGHT_MODULE=/chemin/vers/playwright/index.mjs',
  )
}

/** Arguments : `--clé=valeur`, `--drapeau` (vrai), et les positionnels. */
export function parseArgs(argv = process.argv.slice(2)) {
  const options = { _: [] }
  for (const arg of argv) {
    const match = /^--([^=]+)(?:=(.*))?$/.exec(arg)
    if (match) options[match[1]] = match[2] ?? true
    else options._.push(arg)
  }
  return options
}

/**
 * Niveaux du monde dans l'ordre de leur déblocage, et leurs parties. À tenir en
 * phase avec `WORLD` (src/game/levels/levels.ts).
 */
export const WORLD_ORDER = [
  ...[0, 1, 2, 3, 4, 5].map((s) => ({ id: `string-${s}`, games: 1 })),
  ...[1, 2, 3].map((p) => ({ id: `position-${p}`, games: 10 })),
  ...Array.from({ length: 15 }, (_, i) => ({ id: `neck-${i + 1}`, games: 1 })),
]

/**
 * Progression (`fretable.progress.v1`) où tous les niveaux avant `levelId`
 * sont maîtrisés, avec `stars` étoiles par partie ; `'all'` : le monde entier
 * (le boss s'ouvre) ; `'fresh'` ou rien : une progression vierge.
 */
export function progressUntil(levelId, stars = 2) {
  const games = {}
  if (!levelId || levelId === 'fresh') return { games }
  const end = levelId === 'all' ? WORLD_ORDER.length : WORLD_ORDER.findIndex((l) => l.id === levelId)
  if (end < 0) throw new Error(`Niveau inconnu : ${levelId} (voir WORLD_ORDER)`)
  for (const { id, games: count } of WORLD_ORDER.slice(0, end)) {
    for (let g = 0; g < count; g++) games[`${id}#${g}`] = stars
  }
  return { games }
}

/**
 * Ouvre une page sur le jeu, son état de départ posé une seule fois (un
 * rechargement le garde) : progression, pièces et objets, statistiques.
 * `armed` : consommables en réserve et activés pour la prochaine partie.
 */
export async function openPage(
  browser,
  { viewport = 'desk', progress, coins, armed = [], stats, path = '' } = {},
) {
  const page = await browser.newPage({ viewport: VIEWPORTS[viewport] ?? viewport })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  const wallet =
    coins === undefined && armed.length === 0
      ? null
      : {
          balance: coins ?? 0,
          receipts: [],
          inventory: {
            consumables: Object.fromEntries(armed.map((id) => [id, 1])),
            upgrades: [],
            armed,
          },
        }
  await page.addInitScript(
    (seed) => {
      if (sessionStorage.getItem('e2e-seeded')) return
      if (seed.progress) localStorage.setItem('fretable.progress.v1', JSON.stringify(seed.progress))
      if (seed.wallet) localStorage.setItem('fretable.coins.v1', JSON.stringify(seed.wallet))
      if (seed.stats) localStorage.setItem('fretable.stats.v1', JSON.stringify(seed.stats))
      sessionStorage.setItem('e2e-seeded', '1')
    },
    { progress, wallet, stats },
  )
  await page.goto(BASE_URL + path, { waitUntil: 'networkidle' })
  return { page, errors }
}

/** Depuis l'accueil, ouvre le monde et lance le niveau `levelId` (écran « prêt »). */
export async function openLevel(page, levelId) {
  await page.getByRole('button', { name: 'Jouer' }).click()
  await page.waitForTimeout(400)
  const card = page.locator(`[data-slot=level-card][data-level="${levelId}"] button`)
  const pages = await page.locator('[aria-label="Étapes du monde"] button').count()
  for (let i = 0; i < pages && (await card.count()) === 0; i++) {
    await page.locator('[aria-label="Étapes du monde"] button').nth(i).click()
    await page.waitForTimeout(350)
  }
  if ((await card.count()) === 0) throw new Error(`Carte introuvable : ${levelId}`)
  await card.click()
  await page.waitForTimeout(500)
}

/** Hauteurs MIDI des cordes à vide (accordage standard), de la 6e à la 1re. */
const OPEN_STRINGS = [40, 45, 50, 55, 59, 64]

/**
 * Note demandée sur le manche, lue dans le dessin : corde et case du repère,
 * et sa classe de hauteur ; `null` sans repère à l'écran.
 */
export function readMarker(page) {
  return page.evaluate((open) => {
    const dot = document.querySelector('[data-slot=fretboard-marker-dot]')
    if (!dot) return null
    const cx = +dot.getAttribute('cx')
    const cy = +dot.getAttribute('cy')
    const nearest = (pairs) => pairs.sort((a, b) => a[1] - b[1])[0][0]
    const fret = nearest(
      [...document.querySelectorAll('[data-slot=fretboard-fret-number]')].map((t) => [
        +t.textContent,
        Math.abs(+t.getAttribute('x') - cx),
      ]),
    )
    const string = nearest(
      [...document.querySelectorAll('[data-slot=fretboard-string]')].map((g) => {
        const line = g.querySelector('line')
        const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((k) => +line.getAttribute(k))
        return [+g.dataset.string, Math.abs(y1 + ((cx - x1) / (x2 - x1)) * (y2 - y1) - cy)]
      }),
    )
    return { string, fret, pc: (open[string] + fret) % 12 }
  }, OPEN_STRINGS)
}

/** Touches des notes naturelles (Do → Si) ; Maj pour le dièse. */
const KEYS = { 0: 'q', 2: 's', 4: 'd', 5: 'j', 7: 'k', 9: 'l', 11: 'm' }

/** Touche d'une classe de hauteur : sa lettre, et Maj pour un dièse. */
export function keyOf(pc) {
  return KEYS[pc] ? { key: KEYS[pc], shift: false } : { key: KEYS[pc - 1], shift: true }
}

/** Joue la note `pc` au clavier. */
export async function playNote(page, pc) {
  const { key, shift } = keyOf(pc)
  await page.keyboard.press(shift ? `Shift+${key.toUpperCase()}` : key)
}

/**
 * Joue la partie classique en cours jusqu'à son écran de fin : chaque note
 * reçoit sa réponse `reactionMs` après avoir été lue, juste, sauf quand
 * `wrong(i)` (la i-ème note, à partir de 0) ; `skip(i)` la laisse sans réponse
 * (anneau, métronome). Rend le nombre de notes vues.
 */
export async function playGame(
  page,
  { reactionMs = 400, wrong = () => false, skip = () => false, timeoutMs = 180_000 } = {},
) {
  let last = null
  let seen = 0
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (await page.locator('[data-slot=level-overlay-score]').count()) break
    const note = await readMarker(page)
    const key = note && `${note.string}:${note.fret}`
    if (!note || key === last) {
      await page.waitForTimeout(30)
      continue
    }
    last = key
    const i = seen++
    if (skip(i)) continue
    await page.waitForTimeout(reactionMs)
    await playNote(page, wrong(i) ? (note.pc + 1) % 12 : note.pc)
  }
  return seen
}

/** Texte visible d'un élément, sur une ligne ; `null` s'il est absent. */
export function textOf(page, selector) {
  return page.evaluate(
    (sel) => document.querySelector(sel)?.innerText.replace(/\n+/g, ' | ') ?? null,
    selector,
  )
}

/** Capture d'écran dans `SHOTS_DIR` ; rend son chemin. */
export async function shot(page, name) {
  mkdirSync(SHOTS_DIR, { recursive: true })
  const path = join(SHOTS_DIR, `${name}.png`)
  await page.screenshot({ path })
  return path
}

/** Débordement de la page (px) : 0 quand tout tient à l'écran. */
export function overflowOf(page) {
  return page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
}
