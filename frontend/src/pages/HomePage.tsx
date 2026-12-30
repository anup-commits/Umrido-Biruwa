import { ArrowRight, Camera, FileSearch, ShieldCheck, Stethoscope, Upload } from 'lucide-react'
import { useLanguage } from '../i18n/LanguageContext'

interface HomePageProps {
  onStartScan: (mode: 'camera' | 'upload', cropType?: string) => void
  onOpenHelp: () => void
}

export function HomePage({ onStartScan, onOpenHelp }: HomePageProps) {
  const { t } = useLanguage()
  const steps = [
    { icon: Camera, title: t('step1Title'), desc: t('step1Desc') },
    { icon: FileSearch, title: t('step2Title'), desc: t('step2Desc') },
    { icon: ShieldCheck, title: t('step3Title'), desc: t('step3Desc') },
  ]

  return (
    <div className="animate-fade-in space-y-10 sm:space-y-14">
      <section className="relative overflow-hidden rounded-3xl border border-border bg-white px-5 py-8 sm:px-8 sm:py-10">
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.2fr_.8fr]">
          <div>
            <p className="text-sm font-bold text-primary">{t('heroSupporting')}</p>
            <h1 className="mt-3 max-w-3xl text-3xl font-extrabold leading-[1.12] tracking-tight text-forest sm:text-5xl">{t('heroTitle')}</h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-ink-muted">{t('heroDescription')}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button onClick={() => onStartScan('camera')} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-primary px-6 font-bold text-white hover:bg-primary-hover">
                <Camera className="h-5 w-5" />{t('ctaOpenCamera')}
              </button>
              <button onClick={() => onStartScan('upload')} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-forest/20 bg-cream px-6 font-bold text-forest hover:border-primary">
                <Upload className="h-5 w-5" />{t('ctaUploadPhoto')}
              </button>
            </div>
          </div>
          <div className="relative mx-auto aspect-square w-full max-w-[330px] rounded-full bg-sage-soft/60 p-8">
            <svg viewBox="0 0 280 280" className="h-full w-full" fill="none" aria-label={t('plantIllustrationAria')}>
              <circle cx="140" cy="140" r="112" stroke="#24613E" strokeOpacity=".18" />
              <path d="M140 226V92" stroke="#24613E" strokeWidth="4" strokeLinecap="round" />
              <path d="M138 155C92 148 69 120 62 82C103 81 132 107 138 155Z" fill="#C9E6A0" stroke="#24613E" strokeWidth="3" />
              <path d="M142 126C187 116 210 91 215 52C175 54 148 79 142 126Z" fill="#C9E6A0" stroke="#24613E" strokeWidth="3" />
              <path d="M140 92C113 62 113 34 126 15C151 34 157 63 140 92Z" fill="#C9E6A0" stroke="#24613E" strokeWidth="3" />
              <path d="M140 226C117 244 98 255 76 262M140 226C161 244 180 255 203 262" stroke="#24613E" strokeWidth="2" />
            </svg>
          </div>
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="text-2xl font-extrabold text-forest sm:text-3xl">{t('howItWorksTitle')}</h2>
        <div className="grid gap-4 md:grid-cols-3">{steps.map(({icon:Icon,title,desc}) => <div key={title} className="rounded-3xl border border-border bg-white p-6"><Icon className="h-6 w-6 text-primary"/><h3 className="mt-4 font-bold text-forest">{title}</h3><p className="mt-2 text-sm leading-relaxed text-ink-muted">{desc}</p></div>)}</div>
      </section>

      <section className="grid gap-5 rounded-[2rem] border border-earth/50 bg-earth-soft/70 p-6 sm:p-8 md:grid-cols-[1fr_auto] md:items-center">
        <div><Stethoscope className="h-7 w-7 text-[#7a4b1e]"/><h2 className="mt-4 text-2xl font-extrabold text-forest">{t('expertLandingTitle')}</h2><p className="mt-3 max-w-2xl text-sm leading-relaxed text-forest/80">{t('expertLandingDesc')}</p></div>
        <button onClick={onOpenHelp} className="inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-forest px-6 font-bold text-white hover:bg-primary">{t('homeHelpCardCta')}<ArrowRight className="h-5 w-5"/></button>
      </section>

      <section className="rounded-3xl border border-border bg-white p-6 sm:p-8">
        <h2 className="text-2xl font-extrabold text-forest">{t('aboutTitle')}</h2>
        <div className="mt-4 max-w-3xl space-y-3 text-sm leading-relaxed text-ink-muted">
          <p>{t('aboutParagraph1')}</p><p>{t('aboutParagraph2')}</p><p>{t('aboutParagraph3')}</p>
          <p className="font-semibold text-forest">{t('developedBy')}</p>
        </div>
      </section>

      <footer className="border-t border-border py-8 text-center text-xs text-ink-muted">
        <p className="font-bold text-forest">उम्रिदो बिरुवा · Umrido Biruwa</p>
        <p className="mt-2">{t('footerDisclaimer')}</p>
      </footer>
    </div>
  )
}
