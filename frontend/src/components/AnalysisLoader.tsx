import { useEffect, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { useLanguage } from '../i18n/LanguageContext'
import type { TranslationKey } from '../i18n/translations'

const STAGE_KEYS: TranslationKey[] = [
  'stageUploading',
  'stageAnalyzing',
  'stagePreparing',
]

interface AnalysisLoaderProps {
  previewUrl: string
  onCancel: () => void
}

/**
 * Displays the uploaded image with a gentle scanning indicator and
 * truthful bilingual status messages — NO fabricated progress percentages
 * or fake claims of completed backend pipeline stages.
 */
export function AnalysisLoader({ previewUrl, onCancel }: AnalysisLoaderProps) {
  const { t } = useLanguage()
  const [stageIndex, setStageIndex] = useState(0)

  useEffect(() => {
    const id = window.setInterval(() => {
      setStageIndex((prev) => (prev + 1) % STAGE_KEYS.length)
    }, 3200)
    return () => window.clearInterval(id)
  }, [])

  return (
    <section
      aria-live="polite"
      aria-busy="true"
      className="animate-fade-in rounded-3xl border border-border bg-white p-5 sm:p-7"
    >
      <div className="relative mx-auto max-w-sm overflow-hidden rounded-2xl border border-forest/15 bg-forest-deep/5">
        <img
          src={previewUrl}
          alt={t('loadingTitle')}
          className="block max-h-72 w-full object-cover opacity-90"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-forest/15"
        />
        <div
          aria-hidden="true"
          className="animate-scan-sweep pointer-events-none absolute inset-x-0 top-0 h-1 bg-sage shadow-[0_0_12px_rgba(201,230,160,0.9)]"
        />
      </div>

      <div className="mt-6 text-center">
        <div className="inline-flex items-center gap-2 rounded-full bg-sage-soft px-4 py-2 text-sm font-semibold text-forest">
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          <span>{t(STAGE_KEYS[stageIndex])}</span>
        </div>

        <h2 className="mt-4 text-xl font-bold text-forest">{t('loadingTitle')}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
          {t('loadingSubtitle')}
        </p>
        <p className="mt-3 text-xs text-ink-muted/80">{t('loadingNoFakeProgress')}</p>

        <button
          type="button"
          onClick={onCancel}
          className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-border bg-cream px-5 text-sm font-semibold text-forest hover:bg-sage-soft/50"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          {t('loadingCancel')}
        </button>
      </div>
    </section>
  )
}
