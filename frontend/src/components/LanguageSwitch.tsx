import { useLanguage } from '../i18n/LanguageContext'

export function LanguageSwitch() {
  const { language, setLanguage, t } = useLanguage()

  return (
    <div
      role="group"
      aria-label={t('languageSwitchLabel')}
      className="inline-flex shrink-0 items-center rounded-full border border-border bg-white p-0.5"
    >
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-pressed={language === 'en'}
        className={`min-h-10 min-w-[44px] rounded-full px-2.5 text-xs font-bold tracking-wide transition-colors sm:px-3 ${
          language === 'en'
            ? 'bg-forest text-white'
            : 'text-forest hover:bg-sage-soft/70'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLanguage('ne')}
        aria-pressed={language === 'ne'}
        className={`min-h-10 min-w-[52px] rounded-full px-2.5 text-xs font-semibold transition-colors sm:px-3 ${
          language === 'ne'
            ? 'bg-forest text-white'
            : 'text-forest hover:bg-sage-soft/70'
        }`}
      >
        नेपाली
      </button>
    </div>
  )
}
