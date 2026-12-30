import { useEffect, useState } from 'react'
import { useLanguage } from '../i18n/LanguageContext'
import { checkHealth } from '../lib/api'

type ServiceState = 'checking' | 'online' | 'offline'

export function BackendStatusPill() {
  const { t } = useLanguage()
  const [state, setState] = useState<ServiceState>('checking')

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    checkHealth(controller.signal)
      .then((res) => {
        if (active) setState(res.ok ? 'online' : 'offline')
      })
      .catch(() => {
        if (active && !controller.signal.aborted) {
          setState('offline')
        }
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [])

  const dotClass =
    state === 'online'
      ? 'bg-primary'
      : state === 'offline'
        ? 'bg-earth'
        : 'bg-ink-muted/50'

  const label =
    state === 'online'
      ? t('backendOnline')
      : state === 'offline'
        ? t('backendOffline')
        : t('backendChecking')

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-2.5 py-1 text-xs font-medium text-ink-muted">
      <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}
