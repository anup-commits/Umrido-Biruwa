import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Calendar,
  Camera,
  ChevronRight,
  Clock,
  Loader2,
  RefreshCw,
  Sprout,
} from 'lucide-react'
import { StatusBadge } from '../components/StatusBadge'
import { getCropLabel } from '../data/crops'
import { useLanguage } from '../i18n/LanguageContext'
import { ApiError, getHistory } from '../lib/api'
import { apiErrorTranslationKey, formatAnalysisDate } from '../lib/format'
import type { HistoryItem } from '../types/api'

interface HistoryPageProps {
  onOpenReport: (id: string) => void
  onStartScan: () => void
}

export function HistoryPage({ onOpenReport, onStartScan }: HistoryPageProps) {
  const { language, t } = useLanguage()
  const [items, setItems] = useState<HistoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setErrorMsg(null)

    getHistory(language, controller.signal)
      .then((list) => {
        setItems(list)
      })
      .catch((err) => {
        if (err instanceof ApiError && err.code === 'aborted') return
        if (err instanceof ApiError) {
          setErrorMsg(t(apiErrorTranslationKey(err.code)))
        } else {
          setErrorMsg(t('errNetwork'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => controller.abort()
  }, [language, reloadTick, t])

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-forest sm:text-3xl">
            {t('historyTitle')}
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">{t('historySubtitle')}</p>
        </div>

        {!loading && !errorMsg && items.length > 0 && (
          <span className="rounded-full bg-sage-soft px-3 py-1 text-xs font-semibold text-forest">
            {t('historyCountLabel', { count: items.length })}
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex min-h-[32vh] flex-col items-center justify-center gap-3 rounded-3xl border border-border bg-white p-8 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden="true" />
          <p className="text-sm font-semibold text-forest">{t('historyLoading')}</p>
        </div>
      ) : errorMsg ? (
        <div className="rounded-3xl border border-status-alert-border bg-status-alert-bg p-6 text-center text-status-alert-text">
          <AlertCircle className="mx-auto h-8 w-8" aria-hidden="true" />
          <h2 className="mt-3 text-base font-bold">{t('historyErrorTitle')}</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm">{errorMsg}</p>
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-status-alert-text px-5 text-sm font-semibold text-white hover:opacity-90"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('retry')}
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-forest/25 bg-white p-8 text-center sm:p-12">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sage-soft text-forest">
            <Clock className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-forest">{t('historyEmptyTitle')}</h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-ink-muted">
            {t('historyEmptyBody')}
          </p>
          <button
            type="button"
            onClick={onStartScan}
            className="mt-6 inline-flex min-h-13 items-center gap-2 rounded-2xl bg-primary px-6 text-sm font-bold text-white hover:bg-primary-hover"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            {t('historyEmptyCta')}
          </button>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const cropLabel = getCropLabel(item.cropName, language) ?? t('reportUnknownCrop')
            const dateLabel = formatAnalysisDate(item.createdAt, language)
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onOpenReport(item.id)}
                  className="group flex w-full items-center gap-3.5 rounded-2xl border border-border bg-white p-4 text-left transition-colors hover:border-primary/40 hover:bg-sage-soft/20 sm:p-5"
                >
                  {item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={cropLabel}
                      className="h-16 w-16 shrink-0 rounded-xl border border-border object-cover sm:h-20 sm:w-20"
                    />
                  ) : (
                    <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-sage-soft text-forest sm:h-20 sm:w-20">
                      <Sprout className="h-7 w-7" aria-hidden="true" />
                    </span>
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={item.status} size="sm" />
                    </div>
                    <h2 className="truncate text-base font-bold text-forest">
                      {cropLabel}
                    </h2>
                    <p className="truncate text-sm text-ink-muted">
                      {item.primaryFinding ?? t('historyUnknownFinding')}
                    </p>
                    {dateLabel && (
                      <p className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{dateLabel}</span>
                      </p>
                    )}
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-primary group-hover:text-forest">
                    <span className="hidden sm:inline">{t('historyViewReport')}</span>
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
