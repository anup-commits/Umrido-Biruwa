export type Language = 'en' | 'ne'

export type ResultStatus =
  | 'healthy'
  | 'possible_disease'
  | 'possible_pest'
  | 'uncertain'
  | 'expert_review'
  | 'poor_image_quality'

export interface BoundingBox {
  /** Normalized 0..1 coordinates when coordSpace is 'normalized', or pixels when 'pixels' */
  x: number
  y: number
  width: number
  height: number
  coordSpace: 'normalized' | 'pixels'
  imageWidth?: number
  imageHeight?: number
  label: string
  category?: 'disease' | 'pest' | 'damage' | 'unknown'
  confidence?: number
}

export interface ReferenceSource {
  title: string
  url?: string
  publisher?: string
}

export interface AnalysisReport {
  id: string
  createdAt?: string
  imageUrl?: string
  cropName?: string
  status: ResultStatus
  confirmedCrop?: string
  plantStatus?: string
  scientificName?: string
  plantIdentificationScore?: number
  plantCandidates?: string[]
  typicalSymptoms?: string[]
  statusRaw?: string
  summary?: string
  cause?: string
  possibleDisease?: string
  diseaseCertainty?: string
  detectedPests: string[]
  pestCertainty?: string
  symptoms: string[]
  possibleCauses?: string[]
  alternatives?: string[]
  damageAssessment?: string
  healthStatus?: string
  confidence?: number
  confidenceLabel?: string
  uncertaintyNote?: string
  recommendations: string[]
  actions?: string[]
  management?: string
  prevention: string[]
  expertReferralNote?: string
  expertReviewRecommended: boolean
  aiProvider?: string
  aiModel?: string
  analysisLatencyMs?: number
  providerFailures?: string[]
  exactInsectSpeciesUncertain?: boolean
  sources: ReferenceSource[]
  boundingBoxes: BoundingBox[]
  raw?: unknown
}

export interface HistoryItem {
  id: string
  createdAt?: string
  cropName?: string
  primaryFinding?: string
  status: ResultStatus
  thumbnailUrl?: string
}

export interface HealthStatus {
  ok: boolean
  status?: string
  version?: string
  raw?: unknown
}

export interface DetectPayload {
  confirmCrop?: boolean
  closeup?: File
  cloud?: boolean
  file: File
  language: Language
  cropType?: string
  task?: 'auto' | 'crop' | 'disease' | 'pest'
}

export type ApiErrorCode =
  | 'network'
  | 'timeout'
  | 'rate_limit'
  | 'bad_request'
  | 'payload_too_large'
  | 'unsupported_media'
  | 'not_found'
  | 'server'
  | 'invalid_response'
  | 'aborted'
