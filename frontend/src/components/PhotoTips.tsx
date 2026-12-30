import { useState } from 'react'
import { ChevronDown, Lightbulb, Sun, Focus, Layers, Ban } from 'lucide-react'
import { useLanguage } from '../i18n/LanguageContext'

interface PhotoTipsProps {
  defaultOpen?: boolean
}

export function PhotoTips({ defaultOpen = false }: PhotoTipsProps) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(defaultOpen)

  const tips = [
    { icon: Sun, text: t('photoTip1') },
    { icon: Focus, text: t('photoTip2') },
    { icon: Layers, text: t('photoTip3') },
    { icon: Ban, text: t('photoTip4') },
  ]

  return (
    <div className="rounded-2xl border border-border bg-white">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-forest"
      >
        <span className="inline-flex items-center gap-2">
          <Lightbulb className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{t('photoTipsToggle')}</span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul className="space-y-2.5 border-t border-border px-4 py-3.5">
          {tips.map(({ icon: Icon, text }, idx) => (
            <li key={idx} className="flex items-start gap-2.5 text-sm text-ink-muted">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
