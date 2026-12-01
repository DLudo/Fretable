# Fretable — guide de travail pour Claude

Jeu web pour apprendre les notes du manche de guitare (prototype). React 19,
TypeScript, Vite, Tailwind v4, shadcn/ui, motion, lucide-react ; tests vitest,
lint oxlint, formatage Prettier. Le **README** décrit toutes les règles du jeu
et l'architecture : c'est la référence, à tenir à jour avec chaque changement.

## Façon de travailler

- Répondre en français soutenu, fluide et peu verbeux ; des listes seulement
  quand elles s'imposent.
- Code, commentaires, commits et interface sont en français. Le jeu final sera
  entièrement en anglais : une passe de traduction viendra, garder les textes
  faciles à retrouver.
- **Une session par sujet.** Le dépôt (code, README, ce fichier) tient lieu de
  mémoire : consigner ici toute décision durable prise avec l'utilisateur.
- Git : travailler sur une branche, jamais directement sur `main`. Commits en
  français, titre « Zone : ce qui change », corps qui explique le pourquoi.
  Ouvrir une PR seulement sur demande, fusionner seulement sur demande
  explicite : **fusionner sur `main` redéploie la production** (Vercel).
- Aucun identifiant de modèle dans les commits, PR ou fichiers.
- Avant chaque commit : `npm run check` au vert. Pour tout changement visible,
  vérifier aussi dans le navigateur (`scripts/e2e/`), sur ordinateur et sur
  téléphone à l'horizontale (844 × 390) : chaque écran doit y tenir sans
  défilement.

## Commandes

- `npm ci`, `npm run dev`, `npm run check` (lint, types, tests, formatage).
- `npm run tokens` : jetons du design system vers `design/fretable.tokens.json`
  (Figma : voir `design/README.md`).
- `node scripts/e2e/<script>.mjs` : vérifications dans le navigateur (voir
  `scripts/e2e/README.md`) ; serveur de dev sur le port 5170.
- `node scripts/build-artifact.mjs` : build de l'artefact claude.ai.

## Repères dans le code

- `src/game/config.ts` : **tous les réglages** (barème, combo, triades,
  gammes, boss, objets, ressorts, gardiens, pièces, notation). Ajuster là,
  jamais en dur dans les composants.
- `src/game/levels/levels.ts` : le monde (`WORLD`), ses étapes et niveaux ;
  `NECK_OF_MADNESS` décrit les quinze parties et leurs ressorts.
- `src/game/engine/` : réducteur pur et `useGame` (minuteurs) ;
  `modifiers.ts` : anneau, révision, vies.
- `src/game/boss/` : moteur du boss (curseur de notes, bonus, notes tenues).
- `src/game/progress`, `stats`, `coins`, `items` : données persistées dans
  `localStorage` (`createStoredState`, `src/lib/stored-state.ts`).
- `src/game/sim/simulate.ts` : parties simulées avec le vrai moteur, sur une
  horloge virtuelle, pour l'équilibrage (`variant` pour essayer un réglage).
- `src/components/` : écrans `home`, `world`, `game`, `game/boss`, `stats`,
  `inventory`, cadre commun `screen/SubScreen`.

## Décisions de conception à respecter

- **Difficulté = temps de réaction cible.** `notesForPace(durée, réaction)`
  donne le nombre de notes (révélation de 0,42 s comprise). Palier 4 (monde
  Nails Butcher) : 4,65 s.
- **Monde** : étape 1, une partie de 2 min par corde ; étape 2, trois positions
  (cases 1–5, 5–8, 8–12), dix parties de 45 s chacune ; étape 3, Neck of
  madness, quinze parties à l'allure en dents de scie (4,65 → 3,2 s), gardiens
  aux parties 5, 10 et 15 ; puis le boss. Déblocage dans l'ordre ; un niveau
  vaut les étoiles de sa partie la plus faible.
- **Gardiens** : combo en feu ×3 après 10 bonnes réponses d'affilée sous combo
  (comme le boss), trois vies, +5 000 pièces à la première victoire seulement.
- **Étoiles** : elles ignorent les multiplicateurs « bonus » (lampes, partoche,
  combo en feu) et se jugent sur le score de base.
- **Lampes en surchauffe** : un pari ×5 (prix 15 000), calibré au simulateur
  sur la première partie de Neck of madness ; un test le garde.
- **Statistiques** : maîtrise stricte (au moins 8 sur 10 et moins d'une seconde
  en moyenne), calculée sur les 5 dernières parties classiques.
- **Lisibilité avant tout** : la position d'une note se lit immédiatement
  (apparition par un agrandissement bref, sans oscillation). Les ressorts
  doivent servir l'apprentissage ; écartés car confus : repères effacés,
  bémols, changement de notation, manche inversé, note fantôme, octaves
  (trop faciles).
- **Boss** : notes tenues (20 %, 4 s), une à la fois, jamais sur un dièse (Maj
  tenue au clavier changerait les autres notes), sans autre note sur leur
  touche ni dans leur couloir pendant le maintien.

## Pièges connus

- Playwright : `page.clock` fige les animations motion (panneaux de fin
  invisibles) ; vérifier en temps réel.
- Le serveur de dev lancé en arrière-plan s'arrête au bout d'une heure : le
  relancer au besoin.
- Figma (MCP) : `setBoundVariableForPaint` remet l'opacité de la peinture à 1 ;
  `combineAsVariants` empile les variantes en (0, 0) ; le plan Starter n'offre
  qu'un mode par collection de variables.

## Artefact claude.ai

Le prototype est publié dans l'artefact privé « Fretable » de l'utilisateur.
Pour le mettre à jour : `node scripts/build-artifact.mjs`, puis publier la page
et les fichiers listés sur l'URL de l'artefact existant (la retrouver avec
l'action `list` de l'outil Artifact), en retirant les anciens `assets/index-*`
et `assets/EffectsLab-*` ; les polices sont déjà en ligne.
