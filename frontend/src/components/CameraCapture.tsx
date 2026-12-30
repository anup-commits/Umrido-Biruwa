import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, CameraOff, RefreshCw, Smartphone, Upload } from 'lucide-react'
import { useLanguage } from '../i18n/LanguageContext'

interface CameraCaptureProps {
  onCapture: (file: File) => void
  onFallbackUpload: () => void
  onNativeCameraClick: () => void
}

type CameraState = 'starting' | 'ready' | 'denied' | 'unavailable'

export function CameraCapture({
  onCapture,
  onFallbackUpload,
  onNativeCameraClick,
}: CameraCaptureProps) {
  const { t } = useLanguage()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const requestIdRef = useRef(0)
  const [state, setState] = useState<CameraState>('starting')
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment')
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false)

  const stopStream = useCallback(() => {
    requestIdRef.current += 1
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
  }, [])

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream()
      const currentRequestId = requestIdRef.current
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setState('unavailable')
        return
      }

      setState('starting')
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1600 },
            height: { ideal: 1200 },
          },
          audio: false,
        })
        // Guard against race if user switched mode or unmounted while prompt was open
        if (requestIdRef.current !== currentRequestId) {
          for (const track of stream.getTracks()) {
            track.stop()
          }
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => {})
        }
        if (requestIdRef.current !== currentRequestId) return
        setState('ready')

        if (navigator.mediaDevices.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [])
          if (requestIdRef.current !== currentRequestId) return
          const videoInputs = devices.filter((d) => d.kind === 'videoinput')
          setHasMultipleCameras(videoInputs.length > 1)
        }
      } catch (err) {
        if (requestIdRef.current !== currentRequestId) return
        const name = err instanceof DOMException ? err.name : ''
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setState('denied')
        } else {
          setState('unavailable')
        }
      }
    },
    [stopStream]
  )

  useEffect(() => {
    void startCamera(facingMode)
    return stopStream
  }, [facingMode, startCamera, stopStream])

  const handleCapture = () => {
    const video = videoRef.current
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(
      (blob) => {
        if (!blob) return
        const file = new File([blob], `crop-scan-${Date.now()}.jpg`, {
          type: 'image/jpeg',
          lastModified: Date.now(),
        })
        stopStream()
        onCapture(file)
      },
      'image/jpeg',
      0.9
    )
  }

  if (state === 'denied' || state === 'unavailable') {
    const isDenied = state === 'denied'
    return (
      <div className="rounded-3xl border border-border bg-white p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-status-warn-bg text-status-warn-text">
          <CameraOff className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-base font-bold text-forest">
          {isDenied ? t('cameraPermissionDeniedTitle') : t('cameraUnavailableTitle')}
        </h2>
        <p className="mx-auto mt-2 max-w-sm text-sm text-ink-muted">
          {isDenied ? t('cameraPermissionDeniedBody') : t('cameraUnavailableBody')}
        </p>

        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={onNativeCameraClick}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover"
          >
            <Smartphone className="h-4 w-4" aria-hidden="true" />
            {t('cameraNativeFallback')}
          </button>
          <button
            type="button"
            onClick={onFallbackUpload}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-border bg-cream px-5 text-sm font-semibold text-forest hover:bg-sage-soft/60"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {t('modeUpload')}
          </button>
        </div>

        {isDenied && (
          <button
            type="button"
            onClick={() => void startCamera(facingMode)}
            className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-primary underline underline-offset-4"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('retry')}
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-3xl border border-forest/20 bg-forest-deep">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="block aspect-[3/4] w-full object-cover sm:aspect-[4/3]"
        />

        {state === 'starting' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-forest-deep/90 text-white">
            <Camera className="h-7 w-7 opacity-80" aria-hidden="true" />
            <p className="text-sm font-medium">{t('cameraStarting')}</p>
          </div>
        )}

        {/* Simple corner viewfinder guide — does NOT claim live AI detection */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-6 sm:inset-10"
        >
          <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-4 border-t-4 border-sage" />
          <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-4 border-t-4 border-sage" />
          <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-4 border-l-4 border-sage" />
          <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-4 border-r-4 border-sage" />
        </div>

        <div className="pointer-events-none absolute inset-x-4 bottom-3 flex justify-center">
          <p className="rounded-full bg-forest-deep/80 px-3.5 py-1.5 text-center text-xs font-medium text-white">
            {t('cameraFrameHint')}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onNativeCameraClick}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-border bg-white px-4 text-xs font-semibold text-forest hover:bg-cream"
        >
          <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">{t('cameraNativeFallback')}</span>
        </button>

        <button
          type="button"
          onClick={handleCapture}
          disabled={state !== 'ready'}
          className="inline-flex min-h-14 flex-1 items-center justify-center gap-2.5 rounded-2xl bg-primary px-6 text-base font-bold text-white transition-colors hover:bg-primary-hover active:bg-forest disabled:opacity-50"
        >
          <Camera className="h-5 w-5" aria-hidden="true" />
          {t('cameraCapture')}
        </button>

        {hasMultipleCameras && (
          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
            }
            aria-label={t('cameraSwitch')}
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-border bg-white text-forest hover:bg-cream"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <p className="text-center text-xs text-ink-muted">{t('cameraNoteNoLiveAi')}</p>
    </div>
  )
}
