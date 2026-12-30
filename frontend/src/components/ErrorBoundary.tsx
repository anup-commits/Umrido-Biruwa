import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { TRANSLATIONS } from '../i18n/translations'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
}

function readLang(): 'en' | 'ne' {
  try {
    const saved =
      window.localStorage.getItem('umrido-biruwa-lang') ??
      window.localStorage.getItem('umrido-buria-lang')
    return saved === 'ne' ? 'ne' : 'en'
  } catch {
    return 'en'
  }
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Umrido Biruwa UI error:', error, info)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    const lang = readLang()
    const dict = TRANSLATIONS[lang]

    return (
      <div className="flex min-h-dvh items-center justify-center bg-cream p-6">
        <div className="w-full max-w-md rounded-3xl border border-border bg-white p-6 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-status-alert-bg text-status-alert-text">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-forest">{dict.boundaryTitle}</h1>
          <p className="mt-2 text-sm text-ink-muted">{dict.boundaryBody}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {dict.boundaryReload}
          </button>
        </div>
      </div>
    )
  }
}
