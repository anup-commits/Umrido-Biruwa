import { useLanguage } from '../i18n/LanguageContext'

interface BrandLogoProps {
  compact?: boolean
  onClick?: () => void
}

export function BrandLogo({ compact = false, onClick }: BrandLogoProps) {
  const { t } = useLanguage()

  const content = (
    <span className="inline-flex min-w-0 items-center gap-2 text-left sm:gap-2.5">
      <span
        aria-hidden="true"
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest text-[13px] font-extrabold tracking-[-0.08em] text-sage sm:h-10 sm:w-10"
      >
        UB
        <span className="absolute ml-4 mt-4 h-2 w-2 rounded-full bg-sage" />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-[15px] font-bold tracking-tight text-forest sm:text-lg">
          {t('appName')}
        </span>
        {!compact && (
          <span className="block truncate text-xs font-medium text-ink-muted">
            {t('appSubtitle')}
          </span>
        )}
      </span>
    </span>
  )

  if (!onClick) return content

  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 min-w-0 rounded-xl px-1 py-0.5 transition-opacity hover:opacity-85 active:opacity-75"
    >
      {content}
    </button>
  )
}
