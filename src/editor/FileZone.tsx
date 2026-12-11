import { useId, useRef, useState, type ReactNode } from 'react'
import { Upload, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface FileZoneProps {
  /** Titre de la zone (« Fichier MIDI », « Bande audio »). */
  title: string
  icon: ReactNode
  /** Types acceptés par le sélecteur de fichiers. */
  accept: string
  /** Invitation, tant qu'aucun fichier n'est chargé. */
  hint: string
  /** Nom du fichier chargé, ou `null`. */
  fileName: string | null
  /** Ce que l'on en a tiré (tempo, durée…). */
  details?: ReactNode
  /** Message d'erreur du dernier fichier refusé. */
  error?: string | null
  busy?: boolean
  onFile: (file: File) => void
  onClear: () => void
  /** Panneau propre à la zone, sous ses détails, une fois le fichier chargé (mode « auto »…). */
  extra?: ReactNode
  /** Actions propres à la zone, à côté du bouton de chargement. */
  actions?: ReactNode
}

/** Zone de dépôt d'un fichier : glisser-déposer, ou clic pour parcourir. */
export function FileZone({
  title,
  icon,
  accept,
  hint,
  fileName,
  details,
  error,
  busy = false,
  onFile,
  onClear,
  extra,
  actions,
}: FileZoneProps) {
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <section
      data-slot="editor-file-zone"
      data-loaded={fileName !== null || undefined}
      aria-label={title}
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-lg border border-dashed p-3 transition-colors',
        over ? 'border-marker bg-marker/10' : 'bg-muted/30',
        fileName && 'border-solid bg-card',
      )}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        const file = event.dataTransfer.files[0]
        if (file) onFile(file)
      }}
    >
      <header className="flex items-center gap-2 text-sm font-medium">
        <span className="text-muted-foreground [&_svg]:size-4">{icon}</span>
        {title}
        {fileName && (
          <Button
            size="icon"
            variant="ghost"
            className="ml-auto size-6"
            aria-label={`Retirer ${fileName}`}
            onClick={onClear}
          >
            <X />
          </Button>
        )}
      </header>
      {fileName ? (
        <div className="flex min-w-0 flex-col gap-1 text-xs">
          <span className="truncate font-mono" title={fileName}>
            {fileName}
          </span>
          {details && <div className="text-muted-foreground">{details}</div>}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}
      {fileName && extra}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-2">
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={accept}
          className="sr-only"
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) onFile(file)
          }}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={(event) => {
            event.currentTarget.blur()
            input.current?.click()
          }}
        >
          <Upload />
          {busy ? 'Lecture…' : fileName ? 'Remplacer' : 'Choisir'}
        </Button>
        {actions}
      </div>
    </section>
  )
}
