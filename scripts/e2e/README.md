# Scripts de vérification

Des scripts Playwright pour voir le jeu tourner sans y jouer soi-même : un
automate lit la note sur le manche et la joue au clavier, les captures d'écran
vont dans `scripts/e2e/shots/` (ignoré par git). Ils complètent les tests
unitaires (`npm run check`), qui ne voient ni le rendu ni les minuteurs réels.

## Préparer

1. Lancer le serveur de développement : `npx vite --port 5170 --strictPort`
   (autre adresse : `BASE_URL=http://…/`).
2. Playwright : celui du projet s'il est installé (`npm i -D playwright`),
   sinon `PLAYWRIGHT_MODULE=/chemin/vers/playwright/index.mjs`. Dans les
   sessions Claude Code en ligne, celui préinstallé est trouvé tout seul.

Chaque script part d'un état posé dans `localStorage` (progression, pièces,
objets), sans toucher à celui du navigateur habituel.

## Scripts

| Commande | Ce qu'elle montre |
| --- | --- |
| `node scripts/e2e/world.mjs --progress=neck-5 --viewport=both` | Chaque page de l'écran du monde (cartes, états, débordement), sur ordinateur et téléphone. `--progress` : `fresh`, un niveau (tous ceux d'avant maîtrisés) ou `all`. |
| `node scripts/e2e/play.mjs neck-5 --viewport=phone --wrong=1,2,3` | Une partie jouée jusqu'au bout : écran de départ (règles), fin, crédit de pièces, étoiles. `--reaction=400` (ms), `--wrong` et `--skip` (rangs des notes jouées faux ou laissées sans réponse), `--armed=lamps,partition`, `--coins`. |
| `node scripts/e2e/boss.mjs --seconds=40 --drop=2` | Le boss : chaque note frappée quand son fantôme touche sa cible, les notes tenues maintenues (la n-ième lâchée exprès avec `--drop`). |
| `node scripts/e2e/marker.mjs` | L'apparition du repère, image par image (dépassement, temps de pose). |

`lib.mjs` réunit les outils communs : ouverture d'une page avec son état de
départ, navigation jusqu'à un niveau (`openLevel`), lecture de la note
(`readMarker`), automate de partie (`playGame`). `WORLD_ORDER` y recopie
l'ordre des niveaux du monde : à tenir en phase avec `WORLD`
(`src/game/levels/levels.ts`).

## Artefact claude.ai

`node scripts/build-artifact.mjs [dossier]` construit le prototype pour
l'artefact (base relative, page `fretable.html`) et affiche les fichiers à
publier ; voir l'en-tête du script.
