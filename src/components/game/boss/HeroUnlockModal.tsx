import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Skull, Sparkles, Swords, type LucideIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { CHALLENGES } from '@/game/challenges'
import type { HeroInfo } from '@/game/heroes'
import { TIERS } from '@/game/levels/levels'
import { ease, spring } from '@/theme/motion'

export interface HeroUnlockModalProps {
  /** Héros tout juste débloqué ; `null` : la modale est fermée. */
  hero: HeroInfo | null
  onClose: () => void
}

/** Durée du ruissellement d'étincelles après l'explosion (ms). */
const TRICKLE_MS = 1800

/** Le coffre tremble avant de s'ouvrir (ms). */
const CHARGE_MS = 900

/**
 * Victoire sur un boss qui rallie un nouveau héros : une modale façon coffre de
 * butin. Un écrin violet tremble et se charge, puis éclate : la carte du héros
 * jaillit, et une gerbe de particules part de tout son contour, suivie de
 * quelques étincelles. Elle félicite le joueur et l'envoie trouver son héros
 * dans l'inventaire. Volontairement légère : un voile à peine sombre, sans flou
 * ni rayons, et une animation qui s'arrête d'elle-même. En mouvement réduit,
 * la carte apparaît simplement.
 */
export function HeroUnlockModal({ hero, onClose }: HeroUnlockModalProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  return (
    <AnimatePresence>
      {hero && (
        <UnlockScene
          key={hero.id}
          slot="hero-unlock"
          reward={{
            icon: Skull,
            eyebrow: 'Nouveau héros débloqué',
            title: hero.name,
            subtitle: hero.power,
            // Les héros des anciens paliers 7 et 8 se gagnent en challenge.
            description: `Bravo, tu as terrassé ${hero.tier <= TIERS ? `le boss du palier ${hero.tier}` : hero.name} : il rejoint ta cause. Retrouve-le dans l’inventaire pour le choisir comme héros.`,
            detail: hero.effect,
            actions: [{ label: 'Génial !', onClick: onClose }],
          }}
          onClose={onClose}
          reduceMotion={reduceMotion}
        />
      )}
    </AnimatePresence>
  )
}

export interface ChallengesUnlockModalProps {
  /** La campagne vient d'être finie : l'annonce s'affiche. */
  open: boolean
  /** Referme l'annonce (« Plus tard », Échap). */
  onClose: () => void
  /** Ouvre l'écran des challenges ; sans lui, l'annonce ne propose que de la refermer. */
  onOpen?: () => void
}

/**
 * Campagne finie, le boss du dernier palier à terre : le même coffre de butin
 * que pour un héros annonce l'ouverture du mode Challenges, et propose d'y
 * aller tout de suite.
 */
export function ChallengesUnlockModal({
  open,
  onClose,
  onOpen,
}: ChallengesUnlockModalProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  return (
    <AnimatePresence>
      {open && (
        <UnlockScene
          key="challenges"
          slot="challenges-unlock"
          reward={{
            icon: Swords,
            eyebrow: 'Campagne terminée',
            title: 'Mode Challenges',
            subtitle: `${CHALLENGES.length} boss, ${CHALLENGES.length} musiques`,
            description:
              'Les six paliers sont tombés : tu ne joues plus pour apprendre, mais pour vaincre. Chaque boss t’attend sur sa propre musique, avec sa difficulté. Retrouve-les depuis l’accueil.',
            actions: onOpen
              ? [
                  { label: 'Découvrir les challenges', onClick: onOpen },
                  { label: 'Plus tard', onClick: onClose, variant: 'ghost' },
                ]
              : [{ label: 'Génial !', onClick: onClose }],
          }}
          onClose={onClose}
          reduceMotion={reduceMotion}
        />
      )}
    </AnimatePresence>
  )
}

/** Ce que révèle le coffre : un héros, ou le mode Challenges. */
interface Reward {
  icon: LucideIcon
  eyebrow: string
  title: string
  subtitle: string
  description: string
  /** Précision, masquée sur écran bas. */
  detail?: string
  /** Boutons, le premier prend le focus. */
  actions: { label: string; onClick: () => void; variant?: 'default' | 'ghost' }[]
}

function UnlockScene({
  slot,
  reward,
  onClose,
  reduceMotion,
}: {
  slot: string
  reward: Reward
  onClose: () => void
  reduceMotion: boolean
}) {
  const { icon: Icon } = reward
  const titleId = useId()
  const descriptionId = useId()
  const [opened, setOpened] = useState(reduceMotion)
  const card = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (opened) return
    const timer = window.setTimeout(() => setOpened(true), CHARGE_MS)
    return () => window.clearTimeout(timer)
  }, [opened])
  useEffect(() => {
    if (opened) button.current?.focus({ preventScroll: true })
  }, [opened])

  return (
    <motion.div
      data-slot={slot}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-background/40 p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
    >
      {/* Particules sous la carte : elles partent de son contour, sans masquer son texte. */}
      {opened && !reduceMotion && <ContourBurst target={card} />}

      <AnimatePresence mode="wait">
        {!opened ? (
          <motion.div
            key="chest"
            aria-hidden
            className="grid size-32 place-items-center rounded-3xl border-2 border-boss-violet bg-card shadow-[0_0_16px_-4px_var(--boss-violet)]"
            initial={{ scale: 0.3, opacity: 0 }}
            animate={{
              scale: [1, 1.04, 0.97, 1.08, 0.95, 1.14],
              rotate: [0, -6, 6, -9, 9, 0],
              opacity: 1,
            }}
            exit={{ scale: 1.6, opacity: 0, transition: { duration: 0.18, ease: ease.inQuad } }}
            transition={{ duration: CHARGE_MS / 1000, ease: 'easeIn' }}
          >
            <Sparkles className="size-12 text-boss-violet" />
          </motion.div>
        ) : (
          <motion.div
            key="card"
            ref={card}
            className="relative w-full max-w-sm"
            initial={reduceMotion ? { opacity: 0 } : { scale: 0.2, opacity: 0, rotate: -8 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={reduceMotion ? { duration: 0.2 } : spring.bouncy}
          >
            <div className="relative flex max-h-[calc(100dvh-2rem)] flex-col items-center gap-3 overflow-y-auto rounded-2xl border-2 border-boss-violet bg-card px-6 pt-7 pb-6 text-center short:gap-1.5 short:pt-4 short:pb-4 shadow-[0_0_0_1px_var(--boss-violet),0_0_20px_-6px_var(--boss-violet)]">
              <motion.span
                className="grid size-16 shrink-0 place-items-center rounded-2xl bg-boss-violet text-background short:size-10"
                initial={reduceMotion ? false : { scale: 0, rotate: -90 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ ...spring.pop, delay: 0.15 }}
              >
                <Icon aria-hidden className="size-9 short:size-6" />
              </motion.span>
              <p className="text-xs font-semibold tracking-[0.2em] text-boss-violet uppercase">
                {reward.eyebrow}
              </p>
              <h2 id={titleId} className="text-3xl leading-none font-bold short:text-2xl">
                {reward.title}
              </h2>
              <p className="text-sm font-medium">{reward.subtitle}</p>
              <p id={descriptionId} className="text-sm text-muted-foreground">
                {reward.description}
              </p>
              {reward.detail && (
                <p className="text-xs text-muted-foreground short:hidden">{reward.detail}</p>
              )}
              <div className="mt-2 flex flex-wrap justify-center gap-2 short:mt-1">
                {reward.actions.map((action, i) => (
                  <Button
                    key={action.label}
                    ref={i === 0 ? button : undefined}
                    variant={action.variant ?? 'default'}
                    className="min-w-32"
                    onClick={action.onClick}
                  >
                    {action.label}
                  </Button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
  color: string
}

/**
 * Gerbe de particules qui part de tout le contour de la carte, puis quelques
 * étincelles pendant `TRICKLE_MS` ; la boucle s'arrête quand tout est retombé.
 * Canvas posé sur toute la fenêtre, sans capter les clics.
 */
function ContourBurst({ target }: { target: RefObject<HTMLDivElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const style = getComputedStyle(document.documentElement)
    const violet = style.getPropertyValue('--boss-violet').trim() || '#a855f7'
    const palette = [violet, violet, '#ffd166', '#ffffff', '#ff7ab6']
    // Résolution simple : des points flous à 1× ne se voient pas, et coûtent quatre fois moins.
    const dpr = 1
    const resize = () => {
      el.width = window.innerWidth * dpr
      el.height = window.innerHeight * dpr
    }
    resize()
    window.addEventListener('resize', resize)

    const particles: Particle[] = []
    const rect = () => target.current?.getBoundingClientRect() ?? null
    // Un point du contour (périmètre parcouru de 0 à 1), avec sa normale sortante.
    const onContour = (r: DOMRect, t: number) => {
      const w = r.width
      const h = r.height
      const d = t * 2 * (w + h)
      if (d < w) return { x: r.left + d, y: r.top, nx: 0, ny: -1 }
      if (d < w + h) return { x: r.right, y: r.top + d - w, nx: 1, ny: 0 }
      if (d < 2 * w + h) return { x: r.right - (d - w - h), y: r.bottom, nx: 0, ny: 1 }
      return { x: r.left, y: r.bottom - (d - 2 * w - h), nx: -1, ny: 0 }
    }
    const spawn = (count: number, speed: [number, number], life: [number, number]) => {
      const r = rect()
      if (!r) return
      for (let i = 0; i < count; i++) {
        const p = onContour(r, Math.random())
        const v = speed[0] + Math.random() * (speed[1] - speed[0])
        const spread = (Math.random() - 0.5) * 0.9
        particles.push({
          x: p.x,
          y: p.y,
          vx: (p.nx + spread * Math.abs(p.ny)) * v,
          vy: (p.ny + spread * Math.abs(p.nx)) * v,
          life: 0,
          max: life[0] + Math.random() * (life[1] - life[0]),
          size: 1.5 + Math.random() * 3.5,
          color: palette[Math.floor(Math.random() * palette.length)],
        })
      }
    }
    // L'explosion part quand la carte a jailli (presque à sa taille), puis une
    // seconde vague plus douce ; ensuite, des étincelles ruissellent.
    let burst = 0
    let burstAt = 0

    let frame = 0
    let last = performance.now()
    let trickle = 0
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const r = rect()
      if (burst === 0 && r && r.width > 200) {
        spawn(140, [280, 800], [0.7, 1.4])
        burst = 1
        burstAt = now
      } else if (burst === 1 && now - burstAt > 180) {
        spawn(50, [140, 400], [0.7, 1.3])
        burst = 2
      }
      // Quelques étincelles le long du contour, pendant TRICKLE_MS seulement.
      if (burst > 0 && now - burstAt < TRICKLE_MS) trickle += dt
      while (trickle > 0.08) {
        trickle -= 0.08
        spawn(1, [30, 110], [0.5, 1.1])
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, el.width, el.height)
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        p.life += dt
        if (p.life >= p.max) {
          particles.splice(i, 1)
          continue
        }
        p.vx *= 1 - 1.6 * dt
        p.vy = p.vy * (1 - 1.6 * dt) + 260 * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        const fade = 1 - p.life / p.max
        ctx.globalAlpha = fade
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * fade), 0, Math.PI * 2)
        ctx.fill()
      }
      // Tout est retombé : plus rien à dessiner, la boucle s'arrête.
      if (burst > 0 && particles.length === 0 && now - burstAt > TRICKLE_MS) return
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [target])
  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="pointer-events-none fixed inset-0 size-full"
      style={{ width: '100vw', height: '100vh' }}
    />
  )
}
