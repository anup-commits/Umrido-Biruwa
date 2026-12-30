import type {
  AnalysisReport,
  ApiErrorCode,
  DetectPayload,
  HealthStatus,
  HistoryItem,
  Language,
} from '../types/api'
import { API_CONFIG, buildApiUrl } from './config'
import { normalizeHealth, normalizeHistory, normalizeReport } from './adapter'

export class ApiError extends Error {
  readonly code: ApiErrorCode
  readonly status?: number
  readonly retryable: boolean

  constructor(code: ApiErrorCode, message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.retryable =
      code === 'network' || code === 'timeout' || code === 'rate_limit' || code === 'server'
  }
}

function mapStatusToCode(status: number): ApiErrorCode {
  if (status === 400 || status === 422) return 'bad_request'
  if (status === 404) return 'not_found'
  if (status === 413) return 'payload_too_large'
  if (status === 415) return 'unsupported_media'
  if (status === 429) return 'rate_limit'
  if (status >= 500) return 'server'
  return 'bad_request'
}

function combineAbortSignals(external?: AbortSignal, timeoutMs = API_CONFIG.timeoutMs) {
  const controller = new AbortController()
  let timedOut = false

  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  const onExternalAbort = () => controller.abort()
  if (external) {
    if (external.aborted) {
      controller.abort()
    } else {
      external.addEventListener('abort', onExternalAbort, { once: true })
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      window.clearTimeout(timer)
      if (external) external.removeEventListener('abort', onExternalAbort)
    },
  }
}

async function fetchJson(
  url: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<unknown> {
  const { timeoutMs, signal: externalSignal, ...rest } = options
  const guard = combineAbortSignals(externalSignal ?? undefined, timeoutMs)

  try {
    const response = await fetch(url, {
      ...rest,
      credentials: 'include',
      signal: guard.signal,
    })

    if (!response.ok) {
      let detail = `HTTP ${response.status}`
      try {
        const body = (await response.json()) as { detail?: unknown; message?: unknown; error?: unknown }
        if (typeof body.detail === 'string') detail = body.detail
        else if (typeof body.message === 'string') detail = body.message
        else if (typeof body.error === 'string') detail = body.error
      } catch {
        // Ignore non-JSON error body
      }
      throw new ApiError(mapStatusToCode(response.status), detail, response.status)
    }

    try {
      return await response.json()
    } catch {
      throw new ApiError('invalid_response', 'Server did not return valid JSON')
    }
  } catch (err) {
    if (err instanceof ApiError) throw err
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw guard.didTimeout()
        ? new ApiError('timeout', 'Request timed out')
        : new ApiError('aborted', 'Request cancelled')
    }
    throw new ApiError('network', err instanceof Error ? err.message : 'Network error')
  } finally {
    guard.cleanup()
  }
}

export async function checkHealth(signal?: AbortSignal): Promise<HealthStatus> {
  const url = buildApiUrl(API_CONFIG.endpoints.health)
  const data = await fetchJson(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    timeoutMs: 8000,
    signal,
  })
  return normalizeHealth(data)
}

export async function detectCrop(
  payload: DetectPayload,
  signal?: AbortSignal
): Promise<AnalysisReport> {
  const formData = new FormData()
  formData.append(API_CONFIG.fields.image, payload.file)
  if (payload.confirmCrop) formData.append('confirm_crop','true')
  if (payload.cloud && payload.closeup) formData.append('closeup', payload.closeup)
  formData.append(API_CONFIG.fields.language, payload.language)
  if (payload.cropType && payload.cropType.trim() !== '') {
    formData.append(API_CONFIG.fields.cropType, payload.cropType.trim())
  }

  const url = buildApiUrl(API_CONFIG.endpoints.detect, {
    cloud: String(!!payload.cloud),
    task: payload.task ?? 'auto',
    fallback: 'false',
  })
  const data = await fetchJson(url, {
    method: 'POST',
    body: formData,
    headers: { Accept: 'application/json' },
    signal,
  })
  try {
    return normalizeReport(data, payload.language)
  } catch {
    throw new ApiError('invalid_response', 'Could not parse analysis report')
  }
}

export async function getAnalysisById(
  id: string,
  language: Language,
  signal?: AbortSignal
): Promise<AnalysisReport> {
  const url = buildApiUrl(API_CONFIG.endpoints.analysisById(id), {
    [API_CONFIG.queryParams.language]: language,
  })
  const data = await fetchJson(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  try {
    return normalizeReport(data, language)
  } catch {
    throw new ApiError('invalid_response', 'Could not parse analysis report')
  }
}

export async function getHistory(
  language: Language,
  signal?: AbortSignal
): Promise<HistoryItem[]> {
  const url = buildApiUrl(API_CONFIG.endpoints.history, {
    [API_CONFIG.queryParams.language]: language,
  })
  const data = await fetchJson(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  })
  return normalizeHistory(data, language)
}
