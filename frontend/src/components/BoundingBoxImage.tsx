import { useState } from 'react'
import { ImageOff } from 'lucide-react'
import { useLanguage } from '../i18n/LanguageContext'
import type { BoundingBox } from '../types/api'

interface BoundingBoxImageProps {
  src?: string
  alt: string
  boxes: BoundingBox[]
}

function getBoxStrokeColor(category: BoundingBox['category']): string {
  switch (category) {
    case 'disease':
      return '#b91c1c'
    case 'pest':
      return '#b45309'
    case 'damage':
      return '#9a3412'
    default:
      return '#24613e'
  }
}

export function BoundingBoxImage({ src, alt, boxes }: BoundingBoxImageProps) {
  const { t } = useLanguage()
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  if (!src || loadFailed) {
    return (
      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-cream px-4 text-center text-sm text-ink-muted">
        <ImageOff className="h-7 w-7 opacity-60" aria-hidden="true" />
        <span>{t('reportImageUnavailable')}</span>
      </div>
    )
  }

  const drawableBoxes = boxes.filter((box) => {
    if (box.coordSpace === 'normalized') return true
    const w = box.imageWidth ?? naturalSize?.w
    const h = box.imageHeight ?? naturalSize?.h
    return Boolean(w && h && w > 0 && h > 0)
  })

  return (
    <div className="space-y-2">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-forest-deep/5">
        <img
          src={src}
          alt={alt}
          onLoad={(e) => {
            const el = e.currentTarget
            if (el.naturalWidth > 0 && el.naturalHeight > 0) {
              setNaturalSize({ w: el.naturalWidth, h: el.naturalHeight })
            }
          }}
          onError={() => setLoadFailed(true)}
          className="block max-h-[420px] w-full object-contain"
        />

        {drawableBoxes.length > 0 && naturalSize && (
          <svg
            aria-label={t('reportBoundingBoxesNote')}
            viewBox={`0 0 ${naturalSize.w} ${naturalSize.h}`}
            preserveAspectRatio="xMidYMid meet"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            {drawableBoxes.map((box, idx) => {
              const refW = box.coordSpace === 'pixels' ? (box.imageWidth ?? naturalSize.w) : 1
              const refH = box.coordSpace === 'pixels' ? (box.imageHeight ?? naturalSize.h) : 1
              const x = (box.x / refW) * naturalSize.w
              const y = (box.y / refH) * naturalSize.h
              const width = (box.width / refW) * naturalSize.w
              const height = (box.height / refH) * naturalSize.h
              const color = getBoxStrokeColor(box.category)
              const strokeWidth = Math.max(2, naturalSize.w * 0.005)
              const fontSize = Math.max(12, Math.round(naturalSize.w * 0.028))
              const labelText =
                box.confidence !== undefined
                  ? `${box.label} ${Math.round(box.confidence * 100)}%`
                  : box.label
              const pillY = y > fontSize + 10 ? y - fontSize - 8 : y + 4

              return (
                <g key={`${box.label}-${idx}`}>
                  <rect
                    x={x}
                    y={y}
                    width={width}
                    height={height}
                    fill="none"
                    stroke={color}
                    strokeWidth={strokeWidth}
                    rx={Math.max(4, strokeWidth)}
                  />
                  <rect
                    x={x}
                    y={pillY}
                    width={Math.min(naturalSize.w - x, Math.max(60, labelText.length * fontSize * 0.62))}
                    height={fontSize + 8}
                    fill={color}
                    rx={4}
                  />
                  <text
                    x={x + 6}
                    y={pillY + fontSize}
                    fill="#ffffff"
                    fontSize={fontSize}
                    fontWeight="600"
                    fontFamily="Plus Jakarta Sans, Noto Sans Devanagari, sans-serif"
                  >
                    {labelText}
                  </text>
                </g>
              )
            })}
          </svg>
        )}
      </div>

      {drawableBoxes.length > 0 && (
        <p className="text-xs text-ink-muted">{t('reportBoundingBoxesNote')}</p>
      )}
    </div>
  )
}
