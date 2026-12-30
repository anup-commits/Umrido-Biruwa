import { normalizeReport } from '../lib/adapter'
import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Bug,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  Loader2,
  Printer,
  Share2,
  Sprout,
  Stethoscope,
} from 'lucide-react'
import { BoundingBoxImage } from '../components/BoundingBoxImage'
import { getStatusMeta, StatusBadge } from '../components/StatusBadge'
import { getCropLabel } from '../data/crops'
import { useLanguage } from '../i18n/LanguageContext'
import { ApiError, getAnalysisById } from '../lib/api'
import { apiErrorTranslationKey, formatAnalysisDate } from '../lib/format'
import type { AnalysisReport } from '../types/api'

interface ReportPageProps {
  reportId: string
  initialReport?: AnalysisReport | null
  localPreviewUrl?: string
  onBack: () => void
  onScanAnother: () => void
  onViewHistory: () => void
  onOpenHelp: () => void
}

export function ReportPage({
  reportId,
  initialReport,
  localPreviewUrl,
  onBack,
  onScanAnother,
  onViewHistory,
  onOpenHelp,
}: ReportPageProps) {
  const { language, t } = useLanguage()
  const [report, setReport] = useState<AnalysisReport | null>(
    initialReport && initialReport.id === reportId ? initialReport : null
  )
  const reportRef = useRef<AnalysisReport | null>(report)
  const loadedLangRef = useRef<string | null>(
    initialReport && initialReport.id === reportId ? language : null
  )
  reportRef.current = report

  const [loading, setLoading] = useState(!report)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [shareNote, setShareNote] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    const hasInitialForId = initialReport && initialReport.id === reportId
    if (
      hasInitialForId &&
      reloadTick === 0 &&
      (loadedLangRef.current === null || loadedLangRef.current === language)
    ) {
      setReport(initialReport.raw ? normalizeReport(initialReport.raw,language) : initialReport)
      loadedLangRef.current = language
      setLoading(false)
      setErrorMsg(null)
      return
    }

    if (reportId.startsWith('temp-')) {
      setLoading(false)
      return
    }

    const controller = new AbortController()
    if (!reportRef.current || reportRef.current.id !== reportId) {
      setLoading(true)
    }
    setErrorMsg(null)

    getAnalysisById(reportId, language, controller.signal)
      .then((data) => {
        setReport(data)
        loadedLangRef.current = language
      })
      .catch((err) => {
        if (err instanceof ApiError && err.code === 'aborted') return
        // Keep displaying the already-loaded report when a language re-fetch fails
        if (reportRef.current && reportRef.current.id === reportId) return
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
  }, [reportId, language, initialReport, reloadTick, t])

  const handleShare = async () => {
    if (!report) return
    const statusLabel = t(getStatusMeta(report.status).labelKey)
    const lines = [
      `${t('appName')} — ${t('reportTitle')}`,
      `${t('reportCropLabel')}: ${getCropLabel(report.cropName, language) ?? t('reportUnknownCrop')}`,
      statusLabel,
      report.possibleDisease ? `${t('reportDiseaseLabel')}: ${report.possibleDisease}` : '',
      report.detectedPests.length > 0
        ? `${t('reportPestsLabel')}: ${report.detectedPests.join(', ')}`
        : '',
      t('reportDisclaimerBody'),
    ].filter(Boolean)
    const summaryText = lines.join('\n')

    if (navigator.share) {
      try {
        await navigator.share({
          title: `${t('appName')} — ${t('reportTitle')}`,
          text: summaryText,
        })
        return
      } catch {
        // User cancelled or share failed — fall through silently if cancelled
      }
    }

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(summaryText)
        setShareNote(t('reportCopied'))
        window.setTimeout(() => setShareNote(null), 3000)
        return
      } catch {
        // Fall through to message
      }
    }

    setShareNote(t('reportShareFailed'))
    window.setTimeout(() => setShareNote(null), 4000)
  }

  if (loading) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 rounded-3xl border border-border bg-white p-8 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm font-semibold text-forest">{t('reportLoading')}</p>
      </div>
    )
  }

  if (errorMsg || !report) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-forest hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('back')}
        </button>

        <div className="rounded-3xl border border-status-alert-border bg-status-alert-bg p-6 text-center text-status-alert-text">
          <AlertCircle className="mx-auto h-8 w-8" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold">{errorMsg ?? t('errNotFound')}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setReloadTick((n) => n + 1)}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-status-alert-text px-5 text-sm font-semibold text-white"
            >
              {t('retry')}
            </button>
            <button
              type="button"
              onClick={onScanAnother}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-white px-5 text-sm font-semibold text-forest"
            >
              {t('reportScanAnother')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const meta = getStatusMeta(report.status)
  const cropDisplay = getCropLabel(report.cropName, language) ?? t('reportUnknownCrop')
  const dateDisplay = formatAnalysisDate(report.createdAt, language)
  const photoUrl = report.imageUrl ?? localPreviewUrl
  const visionSucceeded = ['gemini','groq','openrouter'].includes(report.aiProvider ?? '')
  const healthUnavailable = !visionSucceeded && (report.status==='uncertain' || !!report.providerFailures?.length)
  const cropNe = getCropLabel(report.cropName,'ne')
  const exactInsectSpeciesUncertain = report.exactInsectSpeciesUncertain === true
  const hasRichDetails = Boolean(
    report.possibleDisease ||
      report.detectedPests.length > 0 ||
      report.symptoms.length > 0 ||
      report.damageAssessment ||
      report.recommendations.length > 0 ||
      report.prevention.length > 0 ||
      report.summary
  )

  return (
    <div className="animate-fade-in space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-forest hover:bg-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('back')}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 text-xs font-semibold text-forest hover:bg-sage-soft/50"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
            <span>{t('reportShare')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 text-xs font-semibold text-forest hover:bg-sage-soft/50"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t('reportPrint')}</span>
          </button>
        </div>
      </div>

      {shareNote && (
        <div
          role="status"
          className="rounded-xl border border-sage bg-sage-soft px-4 py-2.5 text-xs font-semibold text-forest"
        >
          {shareNote}
        </div>
      )}

      {/* Primary Report Card */}
      <article className="print-card space-y-5 rounded-3xl border border-border bg-white p-5 sm:p-7">
        <header className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusBadge status={report.status} size="md" />
            {dateDisplay && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{dateDisplay}</span>
              </span>
            )}
          </div>

          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-forest sm:text-3xl">
              {t('reportTitle')}
            </h1>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <Sprout className="h-4 w-4 text-primary" aria-hidden="true" />
                <strong className="font-semibold text-forest">{t('reportCropLabel')}:</strong>{' '}
                {report.plantStatus==='possible' && `${t('reportPossible')} `}{cropDisplay} {report.scientificName && <i>({report.scientificName})</i>}
              </span>
              {report.confirmedCrop && <span>{t('reportConfirmedCrop')} · {getCropLabel(report.confirmedCrop,language)}</span>}
              {!report.id.startsWith('temp-') && (
                <span>
                  <strong className="font-semibold text-forest">{t('reportIdLabel')}:</strong>{' '}
                  <span className="font-mono text-xs">{report.id}</span>
                </span>
              )}
            </div>
          </div>

          <h2 className="mt-4 text-2xl font-extrabold text-forest">{cropDisplay}</h2>
          <p className="mt-1 text-sm text-ink-muted">
            {cropNe && cropNe !== cropDisplay ? cropNe : ''}{cropNe && report.scientificName ? ' · ' : ''}{report.scientificName && <i>{report.scientificName}</i>}
          </p>
          {typeof report.plantIdentificationScore==='number' && <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-xs text-ink-muted">
              <span>{t('reportPlantScore')}</span>
              <strong className="text-forest">{Math.round(report.plantIdentificationScore*100)}%</strong>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-forest" style={{width:`${Math.min(100,Math.max(0,report.plantIdentificationScore*100))}%`}}/>
            </div>
          </div>}
          <p className="mt-4 rounded-2xl border border-border bg-cream px-4 py-3 text-sm leading-relaxed text-forest">
            {report.summary ?? t(meta.descKey)}
          </p>
        </header>

        {!!report.plantCandidates?.length && <div><strong>{t('reportPlantCandidates')}</strong>
          <ol className="list-decimal pl-6">{report.plantCandidates.map((name,i)=><li key={i}>{name}</li>)}</ol></div>}
        {/* Original Photo + Genuine Backend Bounding Boxes Only */}
        <BoundingBoxImage
          src={photoUrl}
          alt={`${t('reportTitle')} — ${cropDisplay}`}
          boxes={report.boundingBoxes}
        />

        {/* Key Findings Grid */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {report.possibleDisease && (
            <div className="rounded-2xl border border-border bg-cream/60 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                {t('reportDiseaseLabel')}
              </p>
              <p className="mt-1.5 text-base font-bold text-forest">
                {report.possibleDisease}
              </p>
              {report.diseaseCertainty && <p className="mt-1 text-xs text-ink-muted">{t('reportDiseaseCertainty')} · {report.diseaseCertainty}</p>}
            </div>
          )}

          {!report.possibleDisease && (
            <div className="rounded-2xl border border-border bg-cream/60 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">{t('reportDiseaseLabel')}</p>
              <p className="mt-1.5 text-sm font-semibold text-forest">
                {healthUnavailable
                  ? t('errCloudAnalysis')
                  : visionSucceeded
                    ? t('reportNoDisease')
                    : ''}
              </p>
            </div>
          )}

          {report.detectedPests.length > 0 && (
            <div className="rounded-2xl border border-border bg-cream/60 p-4">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-muted">
                <Bug className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {t('reportPestsLabel')}
              </p>
              <ul className="mt-1.5 space-y-1 text-base font-bold text-forest">
                {report.detectedPests.map((pest, i) => (
                  <li key={i}>{pest}</li>
                ))}
              </ul>
              {report.pestCertainty && <p className="mt-1 text-xs text-ink-muted">{t('reportPestCertainty')} · {report.pestCertainty}</p>}
              {exactInsectSpeciesUncertain && <p className="mt-1 text-xs text-ink-muted">{t('reportInsectUncertain')}</p>}
            </div>
          )}

          {report.detectedPests.length===0 && !healthUnavailable && visionSucceeded && (
            <div className="rounded-2xl border border-border bg-cream/60 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">{t('reportPestsLabel')}</p>
              <p className="mt-1.5 text-sm font-semibold text-forest">
                {t('reportNoPest')}
              </p>
            </div>
          )}

          {report.damageAssessment && (
            <div className="rounded-2xl border border-border bg-cream/60 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                {t('reportDamageLabel')}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-forest">
                {report.damageAssessment}
              </p>
            </div>
          )}

        </div>

        {report.status==='uncertain' && !report.possibleDisease && !report.detectedPests.length &&
          <p>{t('reportUndetermined')}</p>}

        {/* Uncertainty note */}
        {report.uncertaintyNote && (
          <div className="rounded-2xl border border-status-warn-border bg-status-warn-bg p-4 text-status-warn-text">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t('reportUncertaintyTitle')}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed">{report.uncertaintyNote}</p>
          </div>
        )}

        {!!report.typicalSymptoms?.length && <p>{t('reportTypicalSymptoms')} · {report.typicalSymptoms.join(' ')}</p>}
        {report.symptoms.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-base font-bold text-forest">{t('reportSymptomsLabel')}</h2>
            <ul className="space-y-2">
              {report.symptoms.map((symptom, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2.5 rounded-xl border border-border bg-cream/40 px-3.5 py-2.5 text-sm text-forest"
                >
                  <span
                    className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                  <span>{symptom}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {report.healthStatus && <p className="rounded-2xl border border-border bg-cream p-3 text-sm"><strong>{t('reportHealthStatus')}:</strong> {report.healthStatus}</p>}

        {/* Recommendations */}
        {report.recommendations.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 text-base font-bold text-forest">
              <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />
              {report.cause ? t('reportTreatmentManagement') : t('reportRecommendationsTitle')}
            </h2>
            <ul className="space-y-2">
              {report.recommendations.map((rec, i) => (
                <li
                  key={i}
                  className="flex items-start gap-3 rounded-2xl border border-sage bg-sage-soft/45 p-3.5 text-sm leading-relaxed text-forest"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">
                    {i + 1}
                  </span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <details className="rounded-2xl border border-border bg-white p-4">
          <summary className="cursor-pointer text-sm font-bold text-forest">{t('reportMoreDetails')}</summary>
          <div className="mt-3 space-y-3 text-sm text-forest">
            {(report.cause || report.possibleCauses?.length) && <section><h3 className="font-bold">{t('reportPossibleCauses')}</h3>{report.cause && <p>{report.cause}</p>}{!!report.possibleCauses?.length && <ul className="list-disc pl-5">{report.possibleCauses.map((x,i)=><li key={i}>{x}</li>)}</ul>}</section>}
            {report.prevention.length>0 && <section><h3 className="font-bold">{t('reportPrevention')}</h3><ul className="list-disc pl-5">{report.prevention.map((x,i)=><li key={i}>{x}</li>)}</ul></section>}
            {report.management && <section><h3 className="font-bold">{t('reportManagement')}</h3><p>{report.management}</p></section>}
            {!!report.alternatives?.length && <section><h3 className="font-bold">{t('reportAlternatives')}</h3><ul className="list-disc pl-5">{report.alternatives.map((x,i)=><li key={i}>{x}</li>)}</ul></section>}
            {!!report.plantCandidates?.length && <section><h3 className="font-bold">{t('reportAlternativePlants')}</h3><ul className="list-disc pl-5">{report.plantCandidates.map((x,i)=><li key={i}>{x}</li>)}</ul></section>}
          </div>
        </details>

        {!hasRichDetails && (
          <p className="rounded-2xl border border-border bg-cream p-4 text-sm text-ink-muted">
            {t('reportNoDetailsNote')}
          </p>
        )}

        {/* Expert Referral */}
        {(report.expertReviewRecommended || report.expertReferralNote) && (
          <section className="rounded-2xl border border-earth/60 bg-earth-soft/75 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-forest">
              <Stethoscope className="h-5 w-5 text-[#7a4b1e]" aria-hidden="true" />
              {t('reportExpertTitle')}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-forest/90">
              {report.expertReferralNote ?? t('statusDescExpertReview')}
            </p>
            <button
              type="button"
              onClick={onOpenHelp}
              className="no-print mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-forest px-4 text-xs font-bold text-white hover:bg-primary"
            >
              {t('reportGetHelp')}
            </button>
          </section>
        )}

        {/* Reference Sources */}
        {report.sources.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-2 text-base font-bold text-forest">
              <BookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('reportSourcesTitle')}
            </h2>
            <ul className="space-y-2">
              {report.sources.map((src, i) => (
                <li
                  key={i}
                  className="rounded-xl border border-border bg-cream/40 px-3.5 py-2.5 text-sm"
                >
                  {src.url ? (
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-primary underline underline-offset-4 hover:text-forest"
                    >
                      <span>{src.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="font-semibold text-forest">{src.title}</span>
                  )}
                  {src.publisher && (
                    <span className="ml-2 text-xs text-ink-muted">— {src.publisher}</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Screening Disclaimer */}
        <footer className="rounded-2xl border border-border bg-cream p-4">
          <p className="text-xs font-bold text-forest">{t('reportDisclaimerTitle')}</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            {t('reportDisclaimerBody')}
          </p>
        </footer>
      </article>

      {/* Action Buttons */}
      <div className="no-print grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={onScanAnother}
          className="inline-flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-primary px-5 text-sm font-bold text-white hover:bg-primary-hover"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          {t('reportScanAnother')}
        </button>
        <button
          type="button"
          onClick={onViewHistory}
          className="inline-flex min-h-13 items-center justify-center gap-2 rounded-2xl border border-border bg-white px-5 text-sm font-semibold text-forest hover:bg-sage-soft/50"
        >
          <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
          {t('reportViewHistory')}
        </button>
        <button
          type="button"
          onClick={onOpenHelp}
          className="inline-flex min-h-13 items-center justify-center gap-2 rounded-2xl border border-earth/60 bg-earth-soft px-5 text-sm font-semibold text-forest hover:bg-earth/25"
        >
          <Stethoscope className="h-4 w-4 text-[#7a4b1e]" aria-hidden="true" />
          {t('reportGetHelp')}
        </button>
      </div>
    </div>
  )
}

