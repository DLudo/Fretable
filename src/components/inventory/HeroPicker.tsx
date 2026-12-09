import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Lock, Skull, UserRound } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  chooseHero,
  heroInfo,
  unlockHeroForTesting,
  useHeroes,
  type HeroId,
  type HeroInfo,
} from '@/game/heroes'
import { readProgress } from '@/game/progress'
import { cn } from '@/lib/utils'

/** Appuis rapides sur un héros verrouillé qui le débloquent pour les essais. */
const TEST_TAPS = 5
/** Écart maximal entre deux de ces appuis (ms). */
const TEST_TAP_GAP_MS = 600

/**
 * Choix du héros, en tête de l'inventaire : un bandeau de cartes qui défile à
 * l'horizontale, une par boss, plus « Aucun héros ». Comme dans Mega Man,
 * chaque boss vaincu rejoint le joueur avec son pouvoir ; les autres restent
 * verrouillés, leur palier rappelé. Le héros choisi joue toutes les parties
 * classiques, jusqu'à ce qu'on en change.
 */
export function HeroPicker({ className }: { className?: string }): ReactNode {
  const titleId = useId()
  const { selected, heroes } = useHeroes()
  const strip = useRef<HTMLDivElement>(null)
  // Un héros verrouillé se consulte d'un appui, sans être choisi.
  const [preview, setPreview] = useState<HeroId | null>(null)
  const shown = heroes.find((hero) => hero.id === (preview ?? selected)) ?? heroInfo(selected)
  const shownLocked = 'unlocked' in shown && !shown.unlocked

  // À l'ouverture, la carte du héros choisi se place dans le champ.
  useEffect(() => {
    strip.current
      ?.querySelector<HTMLElement>('[aria-checked="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [])

  // Essais : cinq appuis rapides sur un héros verrouillé le débloquent.
  const taps = useRef<{ id: HeroId; count: number; at: number } | null>(null)
  const tapLocked = (hero: HeroInfo, now: number) => {
    setPreview(hero.id)
    const last = taps.current
    const count =
      last && last.id === hero.id && now - last.at < TEST_TAP_GAP_MS ? last.count + 1 : 1
    taps.current = { id: hero.id, count, at: now }
    if (count < TEST_TAPS) return
    taps.current = null
    unlockHeroForTesting(hero)
    choose(hero.id)
  }

  const choose = (id: HeroId) => {
    setPreview(null)
    chooseHero(readProgress(), id)
  }

  const scrollBy = (direction: -1 | 1) => {
    const el = strip.current
    if (!el) return
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' })
  }

  // Flèches du clavier : on passe au héros débloqué voisin, comme dans un groupe de boutons radio.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const open = heroes.filter((hero) => hero.unlocked)
    const at = open.findIndex((hero) => hero.id === selected)
    const next = open[(at + (event.key === 'ArrowRight' ? 1 : -1) + open.length) % open.length]
    if (!next) return
    choose(next.id)
    strip.current
      ?.querySelector<HTMLElement>(`[data-hero="${next.id}"]`)
      ?.focus({ preventScroll: false })
  }

  return (
    <section
      data-slot="hero-picker"
      aria-labelledby={titleId}
      className={cn('mx-auto flex max-w-3xl flex-col gap-3', className)}
    >
      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-lg font-semibold">
            Héros
          </h2>
          <p className="text-sm text-muted-foreground">
            Chaque boss vaincu rejoint ta cause avec son pouvoir. Ton héros joue toutes tes parties
            classiques ; le boss, lui, se combat seul.
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label="Héros précédents"
            onClick={() => scrollBy(-1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Héros suivants"
            onClick={() => scrollBy(1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>

      <div
        ref={strip}
        role="radiogroup"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-4 pt-1 pb-3 [scrollbar-width:thin]"
      >
        {heroes.map((hero) => {
          const checked = hero.id === selected
          const Icon = hero.tier === 0 ? UserRound : hero.unlocked ? Skull : Lock
          return (
            <button
              key={hero.id}
              type="button"
              role="radio"
              data-hero={hero.id}
              aria-checked={checked}
              aria-disabled={!hero.unlocked}
              data-locked={!hero.unlocked || undefined}
              tabIndex={checked ? 0 : -1}
              onClick={(event) =>
                hero.unlocked ? choose(hero.id) : tapLocked(hero, event.timeStamp)
              }
              className={cn(
                'flex w-40 shrink-0 snap-start flex-col gap-2 rounded-xl border bg-card p-3 text-left transition-[border-color,box-shadow,opacity] outline-none focus-visible:ring-2 focus-visible:ring-ring',
                checked
                  ? 'border-boss-violet shadow-[0_0_0_1px_var(--boss-violet),0_0_18px_-4px_var(--boss-violet)]'
                  : 'hover:border-foreground/40',
                !hero.unlocked && 'opacity-55',
                preview === hero.id && 'opacity-80 ring-1 ring-foreground/30',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    'grid size-9 place-items-center rounded-lg',
                    hero.unlocked && hero.tier > 0
                      ? 'bg-boss-violet text-background'
                      : 'bg-secondary text-secondary-foreground',
                  )}
                >
                  <Icon aria-hidden className="size-5" />
                </span>
                {hero.tier > 0 && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Palier {hero.tier}
                  </span>
                )}
              </span>
              <span className="leading-tight font-semibold">{hero.name}</span>
              <span className="text-xs leading-snug text-muted-foreground">
                {hero.unlocked ? hero.power : `Bats le boss du palier ${hero.tier}`}
              </span>
            </button>
          )
        })}
      </div>

      <p
        data-slot="hero-effect"
        aria-live="polite"
        className="rounded-lg border border-dashed px-3 py-2 text-sm"
      >
        <span className="font-semibold">{shown.name}</span>
        {shown.tier > 0 && <span className="text-muted-foreground"> · {shown.power}</span>}
        {shownLocked && (
          <span className="text-muted-foreground">
            {' '}
            · verrouillé, bats le boss du palier {shown.tier}
          </span>
        )}
        <br />
        <span className="text-muted-foreground">{shown.effect}</span>
        {shown.tier > 0 && (
          <>
            <br />
            <span data-slot="hero-boss-effect" className="text-muted-foreground">
              <span className="font-medium text-foreground">Contre le boss :</span>{' '}
              {shown.boss ?? 'sans effet, faute d’équivalent dans un combat en rythme.'}
            </span>
          </>
        )}
      </p>
    </section>
  )
}
