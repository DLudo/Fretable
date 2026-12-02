import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Skull, Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import type { HeroInfo } from '@/game/heroes'
import { ease, spring } from '@/theme/motion'

export interface HeroUnlockModalProps {
  /** Héros tout juste débloqué ; `null` : la modale est fermée. */
  hero: HeroInfo | null
  onClose: () => void
}

/** Le coffre tremble avant de s'ouvrir (ms). */
const CHARGE_MS = 900

/**
 * Victoire sur un boss qui rallie un nouveau héros : une modale façon coffre de
 * butin. Un écrin violet tremble et se charge, puis éclate : la carte du héros
 * jaillit, et une gerbe de particules part de tout son contour, avant que des
 * étincelles continuent d'en faire le tour. Elle félicite le joueur et
 * l'envoie trouver son héros dans l'inventaire. En mouvement réduit, la carte
 * apparaît simplement.
 */
export function HeroUnlockModal({ hero, onClose }: HeroUnlockModalProps): ReactNode {
  const reduceMotion = useReducedMotion() ?? false
  return (
    <AnimatePresence>
      {hero && (
        <UnlockScene key={hero.id} hero={hero} onClose={onClose} reduceMotion={reduceMotion} />
      )}
    </AnimatePresence>
  )
}

function UnlockScene({
  hero,
  onClose,
  reduceMotion,
}: {
  hero: HeroInfo
  onClose: () => void
  reduceMotion: boolean
}) {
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
      data-slot="hero-unlock"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-background/80 p-4 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.25 } }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
    >
      {/* Rayons qui tournent derrière la carte, une fois le coffre ouvert. */}
      {opened && !reduceMotion && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute size-[160vmax] rounded-full opacity-40"
          style={{
            background:
              'repeating-conic-gradient(from 0deg, color-mix(in oklch, var(--boss-life) 55%, transparent) 0deg 8deg, transparent 8deg 22deg)',
            maskImage: 'radial-gradient(circle, black 0%, transparent 45%)',
          }}
          initial={{ scale: 0.2, opacity: 0, rotate: 0 }}
          animate={{ scale: 1, opacity: 0.45, rotate: 360 }}
          transition={{
            scale: { duration: 0.6, ease: ease.outExpo },
            opacity: { duration: 0.6 },
            rotate: { duration: 40, ease: 'linear', repeat: Infinity },
          }}
        />
      )}

      {/* Particules sous la carte : elles partent de son contour, sans masquer son texte. */}
      {opened && !reduceMotion && <ContourBurst target={card} />}

      <AnimatePresence mode="wait">
        {!opened ? (
          <motion.div
            key="chest"
            aria-hidden
            className="grid size-32 place-items-center rounded-3xl border-2 border-boss-life bg-card shadow-[0_0_40px_-4px_var(--boss-life)]"
            initial={{ scale: 0.3, opacity: 0 }}
            animate={{
              scale: [1, 1.04, 0.97, 1.08, 0.95, 1.14],
              rotate: [0, -6, 6, -9, 9, 0],
              opacity: 1,
            }}
            exit={{ scale: 1.6, opacity: 0, transition: { duration: 0.18, ease: ease.inQuad } }}
            transition={{ duration: CHARGE_MS / 1000, ease: 'easeIn' }}
          >
            <Sparkles className="size-12 text-boss-life" />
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
            <div className="relative flex max-h-[calc(100dvh-2rem)] flex-col items-center gap-3 overflow-y-auto rounded-2xl border-2 border-boss-life bg-card px-6 pt-7 pb-6 text-center short:gap-1.5 short:pt-4 short:pb-4 shadow-[0_0_0_1px_var(--boss-life),0_0_60px_-6px_var(--boss-life)]">
              <motion.span
                className="grid size-16 shrink-0 place-items-center rounded-2xl bg-boss-life text-background short:size-10"
                initial={reduceMotion ? false : { scale: 0, rotate: -90 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ ...spring.pop, delay: 0.15 }}
              >
                <Skull aria-hidden className="size-9 short:size-6" />
              </motion.span>
              <p className="text-xs font-semibold tracking-[0.2em] text-boss-life uppercase">
                Nouveau héros débloqué
              </p>
              <h2 id={titleId} className="text-3xl leading-none font-bold short:text-2xl">
                {hero.name}
              </h2>
              <p className="text-sm font-medium">{hero.power}</p>
              <p id={descriptionId} className="text-sm text-muted-foreground">
                Bravo, tu as terrassé le boss du palier {hero.tier} : il rejoint ta cause.
                Retrouve-le dans l’inventaire pour le choisir comme héros.
              </p>
              <p className="text-xs text-muted-foreground short:hidden">{hero.effect}</p>
              <Button ref={button} className="mt-2 min-w-32 short:mt-1" onClick={onClose}>
                Génial !
              </Button>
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
 * Gerbe de particules qui part de tout le contour de la carte, puis un
 * ruissellement d'étincelles qui en fait le tour tant que la modale reste
 * ouverte. Canvas posé sur toute la fenêtre, sans capter les clics.
 */
function ContourBurst({ target }: { target: RefObject<HTMLDivElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const style = getComputedStyle(document.documentElement)
    const violet = style.getPropertyValue('--boss-life').trim() || '#a855f7'
    const palette = [violet, violet, '#ffd166', '#ffffff', '#ff7ab6']
    const dpr = Math.min(2, window.devicePixelRatio || 1)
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
        spawn(420, [300, 900], [0.8, 1.7])
        burst = 1
        burstAt = now
      } else if (burst === 1 && now - burstAt > 180) {
        spawn(160, [140, 420], [0.8, 1.6])
        burst = 2
      }
      if (burst > 0) trickle += dt
      // Étincelles continues le long du contour.
      while (trickle > 0.03) {
        trickle -= 0.03
        spawn(2, [30, 110], [0.5, 1.1])
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, el.width, el.height)
      ctx.globalCompositeOperation = 'lighter'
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
