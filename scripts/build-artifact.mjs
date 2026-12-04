/**
 * Construit le prototype pour l'artefact claude.ai (page « Fretable ») :
 * `vite build` à base relative dans un dossier neuf, puis la page
 * `fretable.html` (modèle : scripts/artifact/page.html) pointant sur les
 * fichiers du build.
 *
 *   node scripts/build-artifact.mjs [dossier]   (défaut : artifact-dist/)
 *
 * Affiche ensuite de quoi publier avec l'outil Artifact : la page
 * (`file_path`) et les fichiers JS et CSS du build (`files`). Les polices
 * (woff2), au nom stable, sont déjà en ligne : inutile de les renvoyer. Les
 * anciens `assets/index-*` et `assets/EffectsLab-*` encore publiés se retirent
 * en les passant à `null` (la liste des fichiers publiés s'obtient avec
 * l'action `list`, `scope: files`).
 */
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const outDir = resolve(process.argv[2] ?? 'artifact-dist')

execFileSync('npx', ['vite', 'build', '--base', './', '--outDir', outDir, '--emptyOutDir'], {
  stdio: 'inherit',
})

const assets = readdirSync(join(outDir, 'assets'))
const find = (pattern) => {
  const name = assets.find((file) => pattern.test(file))
  if (!name) throw new Error(`Fichier introuvable dans le build : ${pattern}`)
  return `assets/${name}`
}
const page = readFileSync(join(here, 'artifact', 'page.html'), 'utf8')
  .replace('%CSS%', find(/^index-.*\.css$/))
  .replace('%JS%', find(/^index-.*\.js$/))
const pagePath = join(outDir, 'fretable.html')
writeFileSync(pagePath, page)

const files = Object.fromEntries(
  assets
    .filter((file) => /\.(js|css)$/.test(file))
    .map((file) => [`assets/${file}`, join(outDir, 'assets', file)]),
)
console.log(JSON.stringify({ file_path: pagePath, files }, null, 2))
