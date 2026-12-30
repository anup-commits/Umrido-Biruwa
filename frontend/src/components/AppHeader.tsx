import { Camera, Clock, HelpCircle, Home } from 'lucide-react'
import { useLanguage } from '../i18n/LanguageContext'
import { BrandLogo } from './BrandLogo'
import { LanguageSwitch } from './LanguageSwitch'

export type RouteName = 'home' | 'scan' | 'report' | 'history' | 'help'

interface AppHeaderProps {
  currentRoute: RouteName
  onNavigate: (route: RouteName) => void
}

export function AppHeader({ currentRoute, onNavigate }: AppHeaderProps) {
  const { t } = useLanguage()

  const navItems: { route: RouteName; label: string; icon: typeof Home }[] = [
    { route: 'home', label: t('navHome'), icon: Home },
    { route: 'scan', label: t('navScan'), icon: Camera },
    { route: 'history', label: t('navHistory'), icon: Clock },
    { route: 'help', label: t('navExperts'), icon: HelpCircle },
  ]

  return (
    <header className="no-print sticky top-0 z-30 border-b border-border bg-cream/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-3 sm:px-6">
        <BrandLogo compact onClick={() => onNavigate('home')} />

        <nav
          aria-label={t('navPrimaryAria')}
          className="hidden items-center gap-1 md:flex"
        >
          {navItems.map(({ route, label, icon: Icon }) => {
            const active =
              currentRoute === route || (currentRoute === 'report' && route === 'history')
            const isScan = route === 'scan'
            return (
              <button
                key={route}
                type="button"
                onClick={() => onNavigate(route)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
                  isScan
                    ? active
                      ? 'bg-forest text-white'
                      : 'bg-primary text-white hover:bg-primary-hover'
                    : active
                      ? 'bg-sage-soft text-forest'
                      : 'text-ink-muted hover:bg-white hover:text-forest'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>

        <LanguageSwitch />
      </div>
    </header>
  )
}
