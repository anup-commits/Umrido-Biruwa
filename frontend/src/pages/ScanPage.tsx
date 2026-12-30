import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  AlertCircle,
  Camera,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import { AnalysisLoader } from '../components/AnalysisLoader'
import { CameraCapture } from '../components/CameraCapture'
import { CropSelector } from '../components/CropSelector'
import { PhotoTips } from '../components/PhotoTips'
import { useLanguage } from '../i18n/LanguageContext'
import { ApiError, detectCrop, checkHealth } from '../lib/api'
import { API_CONFIG } from '../lib/config'
import { apiErrorTranslationKey } from '../lib/format'
import { formatBytes, prepareCropImage, validateImageFile, type PreparedImage } from '../lib/image'
import type { AnalysisReport } from '../types/api'

interface ScanPageProps {
  initialMode?: 'camera' | 'upload'
  initialCropType?: string
  onReportReady: (report: AnalysisReport, previewDataUrl?: string) => void
}

export function ScanPage({
  initialMode = 'upload',
  initialCropType = '',
  onReportReady,
}: ScanPageProps) {
  const { language, t } = useLanguage()
  const [mode, setMode] = useState<'camera' | 'upload'>(initialMode)
  const [cropType, setCropType] = useState(initialCropType)
  const [task,setTask] = useState<'auto'|'crop'|'disease'|'pest'>('auto')
  const [cloud,setCloud] = useState(false)
  const [confirmCrop,setConfirmCrop] = useState(false)
  const [closeup,setCloseup] = useState<File>()
  const [cloudReady,setCloudReady] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    checkHealth(controller.signal).then(({raw}) => {
      if (!controller.signal.aborted) setCloudReady((raw as {cloud_configured?: boolean})?.cloud_configured === true)
    }).catch(() => {})
    return () => controller.abort()
  }, [])
  const [prepared, setPrepared] = useState<PreparedImage | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isPreparing, setIsPreparing] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [canRetry, setCanRetry] = useState(false)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const submittingLockRef = useRef(false)

  useEffect(() => {
    setMode(initialMode)
  }, [initialMode])

  useEffect(() => {
    if (initialCropType) setCropType(initialCropType)
  }, [initialCropType])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const clearSelectedImage = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setConfirmCrop(false)
    setPrepared(null)
    setCloud(false)
    setCloseup(undefined)
    setPreviewUrl(null)
    setErrorMsg(null)
    setCanRetry(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (nativeCameraInputRef.current) nativeCameraInputRef.current.value = ''
  }

  const handleSelectedFile = async (file: File) => {
    setErrorMsg(null)
    setCanRetry(false)

    const validationError = validateImageFile(file)
    if (validationError === 'unsupported_type') {
      setErrorMsg(t('errUnsupportedFile'))
      return
    }
    if (validationError === 'too_large') {
      const maxMb = Math.round(API_CONFIG.maxUploadBytes / (1024 * 1024))
      setErrorMsg(t('errFileTooLarge', { maxMb }))
      return
    }

    setIsPreparing(true)
    try {
      const result = await prepareCropImage(file)
      const nextUrl = URL.createObjectURL(result.file)
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return nextUrl
      })
      setConfirmCrop(false)
      setPrepared(result)
      setCloud(false)
      setCloseup(undefined)
    } catch {
      setErrorMsg(t('errImageProcess'))
    } finally {
      setIsPreparing(false)
    }
  }

  const onFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) void handleSelectedFile(file)
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) void handleSelectedFile(file)
  }

  const handleAnalyze = async () => {
    if (!prepared) {
      setErrorMsg(t('errNoImage'))
      return
    }
    if (submittingLockRef.current) return
    if (!cloud) {
      setErrorMsg(t('errCloudConsent'))
      return
    }

    submittingLockRef.current = true
    setIsSubmitting(true)
    setErrorMsg(null)
    setCanRetry(false)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const report = await detectCrop(
        {
          file: prepared.file,
          language,
          cropType: cropType || undefined,
          cloud: cloudReady && cloud,
          confirmCrop,
          closeup: cloud ? closeup : undefined,
          task,
        },
        controller.signal
      )
      // Preserve a temporary object URL so the report view shows the uploaded photo
      // even if the backend does not return `image_url`
      const photoFallback = URL.createObjectURL(prepared.file)
      onReportReady(report, photoFallback)
    } catch (err) {
      if (err instanceof ApiError && err.code === 'aborted') {
        return
      }
      if (err instanceof ApiError) {
        if (cloud && err.status === 503) {
          setCloud(false)
          setErrorMsg(t('errCloudAnalysis'))
        } else setErrorMsg(t(apiErrorTranslationKey(err.code)))
        setCanRetry(err.retryable || err.code === 'invalid_response')
      } else {
        setErrorMsg(t('errNetwork'))
        setCanRetry(true)
      }
    } finally {
      submittingLockRef.current = false
      setIsSubmitting(false)
      abortRef.current = null
    }
  }

  const handleCancelAnalysis = () => {
    abortRef.current?.abort()
    abortRef.current = null
    submittingLockRef.current = false
    setIsSubmitting(false)
  }

  return (
    <div className="animate-fade-in space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-forest sm:text-3xl">
          {t('scanTitle')}
        </h1>
        <p className="mt-1.5 text-sm text-ink-muted sm:text-base">{t('scanSubtitle')}</p>
      </div>

      {/* Hidden inputs for gallery upload and native smartphone camera fallback */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={onFileInputChange}
        className="sr-only"
        aria-label={t('modeUpload')}
      />
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={onFileInputChange}
        className="sr-only"
        aria-label={t('cameraNativeFallback')}
      />

      {isSubmitting && previewUrl ? (
        <AnalysisLoader previewUrl={previewUrl} onCancel={handleCancelAnalysis} />
      ) : (
        <div className="space-y-5">
          {/* Error Banner (keeps selected image so user can retry immediately) */}
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-status-alert-border bg-status-alert-bg p-4 text-status-alert-text"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-semibold">{errorMsg}</p>
                  {prepared && (
                    <p className="text-xs opacity-90">{t('errRetryHint')}</p>
                  )}
                </div>
              </div>
              {canRetry && prepared && (
                <button
                  type="button"
                  onClick={() => void handleAnalyze()}
                  className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-status-alert-text px-4 text-xs font-bold text-white hover:opacity-90"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('retry')}
                </button>
              )}
            </div>
          )}

          {/* If no image selected yet, show Mode Switcher + Camera or Upload */}
          {!prepared || !previewUrl ? (
            <div className="space-y-4">
              <div
                role="tablist"
                aria-label={t('scanTitle')}
                className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-white p-1.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'camera'}
                  onClick={() => {
                    setMode('camera')
                    setErrorMsg(null)
                  }}
                  className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold transition-colors ${
                    mode === 'camera'
                      ? 'bg-forest text-white'
                      : 'text-forest hover:bg-cream'
                  }`}
                >
                  <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t('modeCamera')}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'upload'}
                  onClick={() => {
                    setMode('upload')
                    setErrorMsg(null)
                  }}
                  className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold transition-colors ${
                    mode === 'upload'
                      ? 'bg-forest text-white'
                      : 'text-forest hover:bg-cream'
                  }`}
                >
                  <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t('modeUpload')}</span>
                </button>
              </div>

              {mode === 'camera' ? (
                <CameraCapture
                  onCapture={(file) => void handleSelectedFile(file)}
                  onFallbackUpload={() => setMode('upload')}
                  onNativeCameraClick={() => nativeCameraInputRef.current?.click()}
                />
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault()
                    setIsDragging(true)
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={onDrop}
                  className={`rounded-3xl border-2 border-dashed p-6 text-center transition-colors sm:p-10 ${
                    isDragging
                      ? 'border-primary bg-sage-soft/50'
                      : 'border-forest/25 bg-white hover:border-primary/60'
                  }`}
                >
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sage-soft text-forest">
                    <ImagePlus className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <h2 className="mt-4 text-lg font-bold text-forest">
                    {t('uploadDropTitle')}
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-sm text-sm text-ink-muted">
                    {t('uploadDropSubtitle')}
                  </p>

                  <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                    <button
                      type="button"
                      disabled={isPreparing}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-primary px-6 text-sm font-bold text-white hover:bg-primary-hover disabled:opacity-60"
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      {t('ctaUploadPhoto')}
                    </button>
                    <button
                      type="button"
                      disabled={isPreparing}
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="inline-flex min-h-13 items-center justify-center gap-2 rounded-2xl border border-border bg-cream px-5 text-sm font-semibold text-forest hover:bg-sage-soft/60 disabled:opacity-60"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      {t('cameraNativeFallback')}
                    </button>
                  </div>

                  <p className="mt-4 text-xs text-ink-muted">{t('uploadFormatsHint')}</p>
                </div>
              )}

              <PhotoTips />
            </div>
          ) : (
            /* Preview + Crop Selector + Submit */
            <section className="space-y-6 rounded-3xl border border-border bg-white p-5 sm:p-6">
              <div>
                <h2 className="text-lg font-bold text-forest">{t('previewTitle')}</h2>
                <p className="mt-1 text-sm text-ink-muted">{t('previewHint')}</p>
              </div>

              <div className="overflow-hidden rounded-2xl border border-border bg-forest-deep/5">
                <img
                  src={previewUrl}
                  alt={t('previewTitle')}
                  className="block max-h-[380px] w-full object-contain"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-cream px-3.5 py-2.5 text-xs text-ink-muted">
                <span className="font-semibold text-forest">
                  {t('uploadSelectedMeta')} · {formatBytes(prepared.finalBytes)} ({prepared.width}×
                  {prepared.height})
                </span>
                {prepared.wasCompressed && (
                  <span className="text-primary">{t('uploadCompressedNote')}</span>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    clearSelectedImage()
                    setMode('camera')
                  }}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-white px-4 text-xs font-semibold text-forest hover:bg-cream"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('retakePhoto')}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-white px-4 text-xs font-semibold text-forest hover:bg-cream"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('replace')}
                </button>
                <button
                  type="button"
                  onClick={clearSelectedImage}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-white px-4 text-xs font-semibold text-status-alert-text hover:bg-status-alert-bg"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('remove')}
                </button>
              </div>

              <hr className="border-border" />

              <CropSelector value={cropType} onChange={crop=>{setCropType(crop);setConfirmCrop(false)}} disabled={isSubmitting} />
              {['cauliflower','cabbage','broccoli'].includes(cropType) && <label className="flex gap-2 text-sm">
                <input type="checkbox" checked={confirmCrop} onChange={e=>setConfirmCrop(e.target.checked)}/>
                {t('scanConfirmCrop')}</label>}
              <fieldset className="space-y-2">
                <legend className="text-sm font-bold text-forest">{t('scanTaskTitle')}</legend>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {([
                    ['auto',t('scanTaskAll')],
                    ['crop',t('scanTaskCrop')],
                    ['disease',t('scanTaskDisease')],
                    ['pest',t('scanTaskPest')],
                  ] as const).map(([value,label]) =>
                    <button key={value} type="button" onClick={()=>setTask(value)}
                      aria-pressed={task===value}
                      className={`min-h-11 rounded-xl border px-3 text-xs font-semibold ${task===value?'border-forest bg-sage-soft text-forest':'border-border bg-white text-forest'}`}>
                      {label}
                    </button>
                  )}
                </div>
              </fieldset>
              <fieldset className="space-y-2 text-sm" disabled={isSubmitting}>
                <legend className="font-bold text-forest">{t('scanCloudConsentTitle')}</legend>
                <label className="flex gap-2"><input type="checkbox" disabled={!cloudReady} checked={cloud} onChange={e=>{setCloud(e.target.checked);if(!e.target.checked)setCloseup(undefined)}}/>
                  {t('scanCloudConsentBody')}</label>
                {!cloudReady && <p>{t('scanCloudUnavailable')}</p>}
                {cloud && <label className="block">{t('scanCloseupLabel')}
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="block" onChange={e=>{
                    const file=e.target.files?.[0]
                    const error=file && validateImageFile(file)
                    setCloseup(error ? undefined : file)
                    if(error){e.target.value='';setErrorMsg(error==='too_large'?t('errFileTooLarge',{maxMb:10}):t('errUnsupportedFile'))}
                  }}/></label>}
              </fieldset>

              <button
                type="button"
                disabled={isSubmitting || isPreparing}
                onClick={() => void handleAnalyze()}
                className="inline-flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-primary px-6 text-base font-bold text-white transition-colors hover:bg-primary-hover active:bg-forest disabled:opacity-60"
              >
                <Sparkles className="h-5 w-5" aria-hidden="true" />
                <span>{t('analyzeButton')}</span>
              </button>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
