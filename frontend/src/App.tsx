import { useCallback, useEffect, useState } from 'react'
import { AppHeader, type RouteName } from './components/AppHeader'
import { BottomNav } from './components/BottomNav'
import { ErrorBoundary } from './components/ErrorBoundary'
import { LanguageProvider, useLanguage } from './i18n/LanguageContext'
import { HelpPage } from './pages/HelpPage'
import { HistoryPage } from './pages/HistoryPage'
import { HomePage } from './pages/HomePage'
import { ReportPage } from './pages/ReportPage'
import { ScanPage } from './pages/ScanPage'
import type { AnalysisReport } from './types/api'

interface RouteState {
  name: RouteName
  reportId?: string
}

function parsePath(pathname: string): RouteState {
  if (pathname.startsWith('/scan')) return { name: 'scan' }
  if (pathname.startsWith('/history')) return { name: 'history' }
  if (pathname.startsWith('/help')) return { name: 'help' }
  const reportMatch = pathname.match(/^\/report\/([^/]+)/)
  if (reportMatch?.[1]) {
    try {
      return { name: 'report', reportId: decodeURIComponent(reportMatch[1]) }
    } catch {
      return { name: 'report', reportId: reportMatch[1] }
    }
  }
  return { name: 'home' }
}

function routeToPath(route: RouteState): string {
  switch (route.name) {
    case 'scan':
      return '/scan'
    case 'history':
      return '/history'
    case 'help':
      return '/help'
    case 'report':
      return `/report/${encodeURIComponent(route.reportId ?? '')}`
    case 'home':
    default:
      return '/'
  }
}

function AppShell() {
  const { t } = useLanguage()
  const [route, setRoute] = useState<RouteState>(() => parsePath(window.location.pathname))
  const [scanMode, setScanMode] = useState<'camera' | 'upload'>('upload')
  const [preselectedCrop, setPreselectedCrop] = useState<string>('')
  const [lastReport, setLastReport] = useState<AnalysisReport | null>(null)
  const [lastPreviewUrl, setLastPreviewUrl] = useState<string | undefined>(undefined)

  const navigate = useCallback((next: RouteState) => {
    const path = routeToPath(next)
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path)
    }
    setRoute(next)
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [])

  useEffect(() => {
    const onPopState = () => {
      setRoute(parsePath(window.location.pathname))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    return () => {
      if (lastPreviewUrl) URL.revokeObjectURL(lastPreviewUrl)
    }
  }, [lastPreviewUrl])

  const handleNavClick = useCallback(
    (name: RouteName) => {
      if (name === 'scan') {
        setPreselectedCrop('')
        setScanMode('camera')
      }
      navigate({ name })
    },
    [navigate]
  )

  const handleStartScan = useCallback(
    (mode: 'camera' | 'upload', cropType?: string) => {
      setScanMode(mode)
      setPreselectedCrop(cropType ?? '')
      navigate({ name: 'scan' })
    },
    [navigate]
  )

  const handleReportReady = useCallback(
    (report: AnalysisReport, previewUrl?: string) => {
      setLastPreviewUrl((prev) => {
        if (prev && prev !== previewUrl) URL.revokeObjectURL(prev)
        return previewUrl
      })
      setLastReport(report)
      navigate({ name: 'report', reportId: report.id })
    },
    [navigate]
  )

  return (
    <div className="flex min-h-dvh flex-col bg-cream text-forest">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-forest focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        {t('skipToContent')}
      </a>

      <AppHeader currentRoute={route.name} onNavigate={handleNavClick} />

      <main
        id="main-content"
        className="main-bottom-pad mx-auto w-full max-w-5xl flex-1 px-4 pt-5 sm:px-6 sm:pt-7"
      >
        {route.name === 'home' && (
          <HomePage
            onStartScan={handleStartScan}
            onOpenHelp={() => navigate({ name: 'help' })}
          />
        )}

        {route.name === 'scan' && (
          <ScanPage
            initialMode={scanMode}
            initialCropType={preselectedCrop}
            onReportReady={handleReportReady}
          />
        )}

        {route.name === 'report' && route.reportId && (
          <ReportPage
            reportId={route.reportId}
            initialReport={lastReport}
            localPreviewUrl={
              lastReport?.id === route.reportId ? lastPreviewUrl : undefined
            }
            onBack={() => navigate({ name: 'history' })}
            onScanAnother={() => handleStartScan('camera')}
            onViewHistory={() => navigate({ name: 'history' })}
            onOpenHelp={() => navigate({ name: 'help' })}
          />
        )}

        {route.name === 'history' && (
          <HistoryPage
            onOpenReport={(id) => navigate({ name: 'report', reportId: id })}
            onStartScan={() => handleStartScan('camera')}
          />
        )}

        {route.name === 'help' && (
          <HelpPage onStartScan={() => handleStartScan('camera')} />
        )}
      </main>

      <footer className="no-print hidden border-t border-border bg-white/70 py-5 md:block">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-1 px-6 text-center text-xs text-ink-muted sm:flex-row sm:text-left">
          <p className="font-semibold text-forest">{t('footerText')}</p>
          <p>{t('footerDisclaimer')}</p>
        </div>
      </footer>

      <BottomNav currentRoute={route.name} onNavigate={handleNavClick} />
    </div>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <AppShell />
      </LanguageProvider>
    </ErrorBoundary>
  )
}
