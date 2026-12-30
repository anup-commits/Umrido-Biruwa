import { Camera, Clock, HelpCircle, Home } from 'lucide-react'
import { useLanguage } from '../i18n/LanguageContext'
import type { RouteName } from './AppHeader'

interface BottomNavProps {
  currentRoute: RouteName
  onNavigate: (route: RouteName) => void
}

export function BottomNav({ currentRoute, onNavigate }: BottomNavProps) {
  const { t } = useLanguage()

  const items: { route: RouteName; label: string; icon: typeof Home; prominent?: boolean }[] = [
    { route: 'home', label: t('navHome'), icon: Home },
    { route: 'scan', label: t('navScan'), icon: Camera, prominent: true },
    { route: 'history', label: t('navHistory'), icon: Clock },
    { route: 'help', label: t('navExperts'), icon: HelpCircle },
  ]

  return (
    <nav
      aria-label={t('navMobileAria')}
      className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white pb-safe-nav md:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-4 items-end gap-1 px-2 pt-2">
        {items.map(({ route, label, icon: Icon, prominent }) => {
          const active =
            currentRoute === route || (currentRoute === 'report' && route === 'history')

          if (prominent) {
            return (
              <button
                key={route}
                type="button"
                onClick={() => onNavigate(route)}
                aria-label={t('navScanAria')}
                aria-current={active ? 'page' : undefined}
                className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-[11px] font-bold text-forest"
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl transition-colors ${
                    active
                      ? 'bg-forest text-white ring-4 ring-sage'
                      : 'bg-primary text-white shadow-sm active:bg-forest'
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                </span>
                <span className="max-w-full truncate">{label}</span>
              </button>
            )
          }

          return (
            <button
              key={route}
              type="button"
              onClick={() => onNavigate(route)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-semibold transition-colors ${
                active
                  ? 'bg-sage-soft/75 text-forest'
                  : 'text-ink-muted hover:bg-cream hover:text-forest'
              }`}
            >
              <Icon
                className="h-5 w-5"
                strokeWidth={active ? 2.3 : 1.9}
                aria-hidden="true"
              />
              <span className="max-w-full truncate">{label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
