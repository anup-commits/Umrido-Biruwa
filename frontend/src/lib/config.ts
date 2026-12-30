const rawBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''

function normalizeBaseUrl(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  return trimmed.replace(/\/+$/, '')
}

function parsePositiveNumber(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

/**
 * Centralized backend integration configuration.
 * If your backend expects different multipart field names or query keys,
 * update the mapping below in one place without touching UI components.
 */
export const API_CONFIG = {
  baseUrl: normalizeBaseUrl(rawBase),
  endpoints: {
    detect: '/api/v1/detect',
    analysisById: (id: string) => `/api/v1/analysis/${encodeURIComponent(id)}`,
    history: '/api/v1/history',
    health: '/health',
  },
  fields: {
    image: 'file',
    language: 'language',
    cropType: 'crop_type',
  },
  queryParams: {
    language: 'language',
    task: 'task',
  },
  timeoutMs: parsePositiveNumber(
    import.meta.env.VITE_REQUEST_TIMEOUT_MS as string | undefined,
    60000
  ),
  maxUploadBytes:
    parsePositiveNumber(import.meta.env.VITE_MAX_UPLOAD_MB as string | undefined, 10) *
    1024 *
    1024,
  maxImageDimension: parsePositiveNumber(
    import.meta.env.VITE_MAX_IMAGE_DIMENSION as string | undefined,
    2048
  ),
  acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
} as const

export function buildApiUrl(path: string, params?: Record<string, string | undefined>): string {
  const full = `${API_CONFIG.baseUrl}${path}`
  if (!params) return full
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, value)
    }
  }
  const qs = search.toString()
  return qs ? `${full}?${qs}` : full
}
