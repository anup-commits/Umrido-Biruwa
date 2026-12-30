import { Bean, Carrot, Cherry, Flower2, Leaf, Sprout, Wheat } from 'lucide-react'
import { CROP_CATEGORIES, EXTRA_CROPS, type CropCategory } from '../data/crops'
import { useLanguage } from '../i18n/LanguageContext'

export function CropIcon({ icon, className }: { icon: CropCategory['icon']; className?: string }) {
  switch (icon) {
    case 'wheat':
      return <Wheat className={className} aria-hidden="true" />
    case 'corn':
      return <Sprout className={className} aria-hidden="true" />
    case 'carrot':
      return <Carrot className={className} aria-hidden="true" />
    case 'cherry':
      return <Cherry className={className} aria-hidden="true" />
    case 'flower':
      return <Flower2 className={className} aria-hidden="true" />
    case 'bean':
      return <Bean className={className} aria-hidden="true" />
    case 'leaf':
    default:
      return <Leaf className={className} aria-hidden="true" />
  }
}

interface CropSelectorProps {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}

export function CropSelector({ value, onChange, disabled }: CropSelectorProps) {
  const { language, t } = useLanguage()

  return (
    <fieldset disabled={disabled} className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <legend className="text-sm font-bold text-forest">{t('cropSelectTitle')}</legend>
        <span className="text-xs font-medium text-ink-muted">{t('optional')}</span>
      </div>
      <p className="text-xs text-ink-muted">{t('cropSelectHint')}</p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[...CROP_CATEGORIES,...EXTRA_CROPS].map((crop) => {
          const selected = value === crop.apiValue
          return (
            <button
              key={crop.id}
              type="button"
              onClick={() => onChange(selected ? '' : crop.apiValue)}
              aria-pressed={selected}
              className={`flex min-h-12 items-center gap-2 rounded-2xl border px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                selected
                  ? 'border-forest bg-sage-soft text-forest'
                  : 'border-border bg-white text-forest hover:border-primary/40 hover:bg-cream'
              }`}
            >
              <CropIcon
                icon={crop.icon}
                className={`h-4 w-4 shrink-0 ${selected ? 'text-forest' : 'text-primary'}`}
              />
              <span className="min-w-0 truncate">{crop.label[language]}</span>
            </button>
          )
        })}
      </div>

      {['wheat','lentil','mustard'].includes(value) && <p className="text-sm text-forest">{t('cropPestOnlyNote')}</p>}
      {value !== '' && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="min-h-11 rounded-xl px-2 text-xs font-semibold text-primary underline underline-offset-4 hover:text-forest"
        >
          {t('cropNotSure')}
        </button>
      )}
    </fieldset>
  )
}

