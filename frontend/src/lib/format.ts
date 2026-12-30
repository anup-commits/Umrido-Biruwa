import type { ApiErrorCode, Language } from '../types/api'
import type { TranslationKey } from '../i18n/translations'

export function formatAnalysisDate(iso: string | undefined, language: Language): string | undefined {
  if (!iso) return undefined
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  try {
    return new Intl.DateTimeFormat(language === 'ne' ? 'ne-NP' : 'en-GB', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date)
  } catch {
    return date.toLocaleString()
  }
}

export function apiErrorTranslationKey(code: ApiErrorCode): TranslationKey {
  switch (code) {
    case 'network':
      return 'errNetwork'
    case 'timeout':
      return 'errTimeout'
    case 'rate_limit':
      return 'errRateLimit'
    case 'bad_request':
      return 'errBadRequest'
    case 'payload_too_large':
      return 'errPayloadTooLarge'
    case 'unsupported_media':
      return 'errUnsupportedMedia'
    case 'not_found':
      return 'errNotFound'
    case 'server':
      return 'errServer'
    case 'invalid_response':
    case 'aborted':
    default:
      return 'errInvalidResponse'
  }
}
