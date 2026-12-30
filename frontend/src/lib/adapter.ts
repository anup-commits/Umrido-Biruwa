import type {
  AnalysisReport,
  BoundingBox,
  HealthStatus,
  HistoryItem,
  Language,
  ReferenceSource,
  ResultStatus,
} from '../types/api'
import { API_CONFIG } from './config'

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(obj: UnknownRecord, keys: string[], lang?: Language): string | undefined {
  for (const key of keys) {
    const val = obj[key]
    if (typeof val === 'string' && val.trim() !== '') return val.trim()
    if (lang && isRecord(val)) {
      const localized = val[lang] ?? val.en ?? val.ne
      if (typeof localized === 'string' && localized.trim() !== '') return localized.trim()
    }
  }
  return undefined
}

function readStringList(obj: UnknownRecord, keys: string[], lang?: Language): string[] {
  for (const key of keys) {
    const val = obj[key]
    if (Array.isArray(val)) {
      const items: string[] = []
      for (const entry of val) {
        if (typeof entry === 'string' && entry.trim() !== '') {
          items.push(entry.trim())
        } else if (isRecord(entry)) {
          const text = readString(
            entry,
            ['text', 'description', 'title', 'name', 'label', 'symptom', 'action', 'step', 'value'],
            lang
          )
          if (text) items.push(text)
        }
      }
      if (items.length > 0) return items
    } else if (typeof val === 'string' && val.trim() !== '') {
      return [val.trim()]
    } else if (lang && isRecord(val)) {
      const localized = val[lang] ?? val.en ?? val.ne
      if (Array.isArray(localized)) {
        const items = localized.filter(
          (item): item is string => typeof item === 'string' && item.trim() !== ''
        )
        if (items.length > 0) return items.map((s) => s.trim())
      } else if (typeof localized === 'string' && localized.trim() !== '') {
        return [localized.trim()]
      }
    }
  }
  return []
}

function readConfidence(obj: UnknownRecord, keys: string[]): number | undefined {
  for (const key of keys) {
    const val = obj[key]
    if (typeof val === 'number' && Number.isFinite(val)) {
      // Accept either 0..1 ratio or 0..100 percentage from backend
      if (val >= 0 && val <= 1) return val
      if (val > 1 && val <= 100) return val / 100
    }
  }
  return undefined
}

function readBoolean(obj: UnknownRecord, keys: string[]): boolean | undefined {
  for (const key of keys) {
    if (typeof obj[key] === 'boolean') return obj[key]
  }
  return undefined
}

function resolveMediaUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  if (/^(https?:|data:image\/|blob:)/i.test(url)) return url
  if (url.startsWith('/')) return `${API_CONFIG.baseUrl}${url}`
  return url
}

function safeExternalUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString()
    }
  } catch {
    return undefined
  }
  return undefined
}

function normalizeStatus(
  rawStatus: string | undefined,
  opts: {
    hasDisease: boolean
    hasPest: boolean
    expertReview: boolean
    imageQualityIssue: boolean
    uncertainFlag: boolean
  }
): ResultStatus {
  const s = (rawStatus ?? '').toLowerCase().trim()

  if (
    s.includes('poor') ||
    s.includes('quality') ||
    s.includes('blurry') ||
    s.includes('insufficient') ||
    s.includes('invalid_image') ||
    opts.imageQualityIssue
  ) {
    return 'poor_image_quality'
  }
  if (s.includes('expert') || s.includes('refer') || s.includes('manual') || opts.expertReview) {
    return 'expert_review'
  }
  if (s.includes('uncertain') || s.includes('unknown') || s.includes('inconclusive') || s.includes('low_confidence') || opts.uncertainFlag) {
    return 'uncertain'
  }
  if (s.includes('pest') || s.includes('insect') || s.includes('worm') || s.includes('mite') || (opts.hasPest && !opts.hasDisease)) {
    return 'possible_pest'
  }
  if (s.includes('disease') || s.includes('blight') || s.includes('rust') || s.includes('infected') || s.includes('spot') || opts.hasDisease) {
    return 'possible_disease'
  }
  if (s.includes('healthy') || s.includes('normal') || s.includes('no_issue') || s.includes('clear')) {
    return 'healthy'
  }
  // Default cautiously to uncertain rather than falsely claiming healthy
  return 'uncertain'
}

function parseBoundingBoxes(root: UnknownRecord): BoundingBox[] {
  const candidates = [
    root.bounding_boxes,
    root.boundingBoxes,
    root.detections,
    root.boxes,
    root.regions,
  ]
  const rawList = candidates.find((c) => Array.isArray(c)) as unknown[] | undefined
  if (!rawList) return []

  const imageWidth =
    typeof root.image_width === 'number' && root.image_width > 0
      ? root.image_width
      : undefined
  const imageHeight =
    typeof root.image_height === 'number' && root.image_height > 0
      ? root.image_height
      : undefined

  const boxes: BoundingBox[] = []
  for (const item of rawList) {
    if (!isRecord(item)) continue

    let x: number | undefined
    let y: number | undefined
    let width: number | undefined
    let height: number | undefined

    const boxObj = isRecord(item.bbox)
      ? item.bbox
      : isRecord(item.box)
        ? item.box
        : undefined
    const boxArr = Array.isArray(item.bbox)
      ? item.bbox
      : Array.isArray(item.box)
        ? item.box
        : undefined

    if (boxObj) {
      if (
        typeof boxObj.x === 'number' &&
        typeof boxObj.y === 'number' &&
        typeof boxObj.width === 'number' &&
        typeof boxObj.height === 'number'
      ) {
        x = boxObj.x
        y = boxObj.y
        width = boxObj.width
        height = boxObj.height
      } else if (
        typeof boxObj.x1 === 'number' &&
        typeof boxObj.y1 === 'number' &&
        typeof boxObj.x2 === 'number' &&
        typeof boxObj.y2 === 'number'
      ) {
        x = boxObj.x1
        y = boxObj.y1
        width = boxObj.x2 - boxObj.x1
        height = boxObj.y2 - boxObj.y1
      }
    } else if (boxArr && boxArr.length === 4 && boxArr.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      const [a, b, c, d] = boxArr as [number, number, number, number]
      const format = readString(item, ['format', 'bbox_format'])?.toLowerCase()
      if (format === 'xyxy' || (c > a && d > b && c <= 1 && d <= 1)) {
        x = a
        y = b
        width = c - a
        height = d - b
      } else {
        x = a
        y = b
        width = c
        height = d
      }
    } else if (
      typeof item.x === 'number' &&
      typeof item.y === 'number' &&
      typeof item.width === 'number' &&
      typeof item.height === 'number'
    ) {
      x = item.x
      y = item.y
      width = item.width
      height = item.height
    } else if (
      typeof item.x1 === 'number' &&
      typeof item.y1 === 'number' &&
      typeof item.x2 === 'number' &&
      typeof item.y2 === 'number'
    ) {
      x = item.x1
      y = item.y1
      width = item.x2 - item.x1
      height = item.y2 - item.y1
    }

    if (
      x === undefined ||
      y === undefined ||
      width === undefined ||
      height === undefined ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0
    ) {
      continue
    }

    const isNormalized = x >= 0 && y >= 0 && x <= 1 && y <= 1 && width <= 1 && height <= 1
    const rawCat = readString(item, ['category', 'type', 'kind'])?.toLowerCase() ?? ''
    let category: BoundingBox['category'] = 'unknown'
    if (rawCat.includes('pest') || rawCat.includes('insect')) category = 'pest'
    else if (rawCat.includes('disease') || rawCat.includes('lesion')) category = 'disease'
    else if (rawCat.includes('damage')) category = 'damage'

    const label = readString(item, ['label', 'name', 'class', 'class_name']) ?? 'Detection'
    const confidence = readConfidence(item, ['confidence', 'score', 'probability'])

    boxes.push({
      x,
      y,
      width,
      height,
      coordSpace: isNormalized ? 'normalized' : 'pixels',
      imageWidth,
      imageHeight,
      label,
      category,
      confidence,
    })
  }

  return boxes
}

function parseSources(root: UnknownRecord, lang?: Language): ReferenceSource[] {
  const candidates = [root.sources, root.references, root.reference_sources, root.citations]
  const rawList = candidates.find((c) => Array.isArray(c)) as unknown[] | undefined
  if (!rawList) return []

  const sources: ReferenceSource[] = []
  for (const item of rawList) {
    if (typeof item === 'string' && item.trim() !== '') {
      const url = safeExternalUrl(item.trim())
      sources.push({ title: url ? new URL(url).hostname : item.trim(), url })
    } else if (isRecord(item)) {
      const title = readString(item, ['title', 'name', 'label', 'source'], lang)
      const url = safeExternalUrl(readString(item, ['url', 'link', 'href']))
      const publisher = readString(item, ['publisher', 'organization', 'org'])
      if (title || url) {
        sources.push({
          title: title ?? (url ? new URL(url).hostname : 'Reference'),
          url,
          publisher,
        })
      }
    }
  }
  return sources
}

/**
 * Unwraps common envelope shapes like `{ data: {...} }` or `{ report: {...} }`
 */
function unwrapPayload(raw: unknown): UnknownRecord {
  if (!isRecord(raw)) {
    throw new Error('Expected JSON object from backend')
  }
  for (const wrapperKey of ['data', 'result', 'analysis', 'report']) {
    const inner = raw[wrapperKey]
    if (isRecord(inner)) {
      return inner
    }
  }
  return raw
}

export function normalizeReport(raw: unknown, language: Language): AnalysisReport {
  const root = unwrapPayload(raw)
  const content = root[language]
  if (typeof root.id === 'string' && isRecord(content) && typeof content.title === 'string') {
    const code = String(root.code ?? '')
    const status: ResultStatus = root.status === 'no_visible_signs' ? 'healthy'
      : root.status !== 'possible' ? 'uncertain'
      : content.pest || code.startsWith('IP') || code==='PV35' ? 'possible_pest'
      : content.disease || code.startsWith('PV') || code.startsWith('RI') ? 'possible_disease' : 'uncertain'
    const crop = typeof root.reference === 'string' && code.startsWith('PV')
      ? root.reference.split('___')[0].replaceAll('_',' ') : code.startsWith('RI') ? 'rice' : undefined
    const selected = typeof root.crop_type === 'string' && root.crop_type !== 'other' ? root.crop_type : ''
    const title = content.title
    const guide = root.status==='possible' && isRecord(root.guidance) ? root.guidance : undefined
    const local = guide?.[language]
    const advice = isRecord(local) ? local : {}
    const confirm = language==='ne'?'उपचार गर्नुअघि स्थानीय कृषि प्राविधिकसँग पुष्टि गर्नुहोस्।':'Confirm with a local agricultural expert before treatment.'
    return {
      id: root.id, createdAt: readString(root,['created']), status, cropName: readString(content,['plant']) || readString(root,['identified_crop']) || crop || (root.plant_status ? undefined : selected || undefined),
      confirmedCrop: readString(root,['user_confirmed_crop']), plantStatus: readString(root,['plant_status']), scientificName: readString(root,['scientific_name']),
      plantIdentificationScore: typeof root.plant_identification_score==='number' ? root.plant_identification_score : undefined,
      plantCandidates: Array.isArray(root.plant_candidates) ? root.plant_candidates.filter(isRecord).map(c=>[c.name,c.scientific_name].filter(Boolean).join(' · ')) : [],
      summary: [title,content.evidence].filter(Boolean).join(' · '),
      possibleDisease: readString(content,['disease']) ?? (status==='possible_disease' && (code.startsWith('PV') || code.startsWith('RI')) ? title : undefined),
      diseaseCertainty: readString(content,['disease_certainty']),
      detectedPests: content.pest ? readStringList(content,['pest']) : status==='possible_pest' ? [title] : [],
      pestCertainty: readString(content,['pest_certainty']),
      damageAssessment: readString(content,['damage']),
      healthStatus: readString(content,['health_status']),
      possibleCauses: readStringList(content,['possible_causes']),
      alternatives: readStringList(content,['alternatives']),
      uncertaintyNote: [readString(content,['uncertainty']), root.confirm_variety ? (language==='ne'?'काउली, बन्दा वा ब्रोकाउली हो भनेर फूल वा टाउको हेरी पुष्टि गर्नुहोस्।':'Please confirm cabbage, broccoli or cauliflower by checking the head or flowers.') : ''].filter(Boolean).join(' '),
      cause: readString(advice,['cause']), typicalSymptoms: readStringList(advice,['symptoms']),
      symptoms: readStringList(content,['symptoms']),
      recommendations: guide ? readStringList(advice,['management'])
        : readStringList(content,['actions']).length > 0 ? readStringList(content,['actions'])
        : readString(content,['management']) ? [readString(content,['management'])!] : [confirm],
      actions: readStringList(content,['actions']),
      management: readString(content,['management']),
      prevention: guide ? readStringList(advice,['prevention']) : readString(content,['prevention']) ? [readString(content,['prevention'])!] : [],
      expertReferralNote: guide ? confirm : undefined,
      aiProvider: readString(root,['ai_provider']) ?? readString(root,['provider']),
      aiModel: readString(root,['ai_model']),
      analysisLatencyMs: typeof root.latency_ms==='number' ? root.latency_ms : undefined,
      providerFailures: Array.isArray(root.provider_failures) ? root.provider_failures.filter(isRecord).map(f=>`${readString(f,['provider']) ?? 'Provider'}: ${readString(f,['reason']) ?? 'Failed'}`) : [],
      exactInsectSpeciesUncertain: /exact insect species uncertain|निश्चित कीरा प्रजाति/.test(readString(content,['uncertainty']) ?? ''),
      sources: guide ? parseSources(guide,language) : [],
      boundingBoxes: [], expertReviewRecommended: root.expert_referral===true || status==='uncertain', raw
    }
  }

  const id =
    readString(root, ['id', 'analysis_id', 'report_id', '_id']) ??
    (isRecord(raw) ? readString(raw, ['id', 'analysis_id', 'report_id']) : undefined) ??
    `temp-${Date.now()}`

  const createdAt = readString(root, ['created_at', 'createdAt', 'analyzed_at', 'timestamp', 'date'])
  const cropName = readString(root, ['crop_name', 'cropName', 'crop', 'crop_type', 'identified_crop', 'plant'], language)

  const imageUrl = resolveMediaUrl(
    readString(root, ['image_url', 'imageUrl', 'photo_url', 'annotated_image_url', 'thumbnail_url'])
  )

  const possibleDisease = readString(
    root,
    ['possible_disease', 'disease', 'disease_name', 'primary_disease', 'diagnosis'],
    language
  )

  const detectedPests = readStringList(
    root,
    ['detected_pests', 'pests', 'pest_names', 'possible_pests', 'pest'],
    language
  )

  const symptoms = readStringList(
    root,
    ['visible_symptoms', 'symptoms', 'observed_symptoms', 'findings'],
    language
  )

  const damageObj = isRecord(root.damage_assessment)
    ? root.damage_assessment
    : isRecord(root.damage)
      ? root.damage
      : undefined
  const damageAssessment = damageObj
    ? readString(damageObj, ['summary', 'description', 'level', 'severity'], language)
    : readString(root, ['damage_assessment', 'damage', 'severity', 'severity_level'], language)

  const confidence = readConfidence(root, ['confidence', 'confidence_score', 'score'])
  const confidenceLabel = readString(root, ['confidence_label', 'confidence_level', 'certainty'], language)

  const uncertaintyNote = readString(
    root,
    ['uncertainty_note', 'uncertainty', 'uncertainty_reason', 'warning', 'limitation'],
    language
  )

  const recommendations = readStringList(
    root,
    ['recommendations', 'agricultural_recommendations', 'actions', 'management', 'advice', 'next_steps'],
    language
  )

  const prevention = readStringList(
    root,
    ['prevention', 'prevention_guidance', 'preventive_measures', 'prevention_tips'],
    language
  )

  const expertObj = isRecord(root.expert_referral) ? root.expert_referral : undefined
  const expertReferralNote = expertObj
    ? readString(expertObj, ['note', 'reason', 'message', 'recommendation'], language)
    : readString(root, ['expert_referral', 'expert_note', 'referral_note'], language)

  const expertFlag =
    readBoolean(root, ['expert_review_recommended', 'needs_expert_review', 'refer_to_expert']) ??
    (expertObj ? readBoolean(expertObj, ['recommended', 'required']) : undefined) ??
    false

  const uncertainFlag = readBoolean(root, ['is_uncertain', 'uncertain']) ?? false
  const imageQualityIssue =
    readBoolean(root, ['insufficient_quality', 'poor_image_quality', 'image_quality_failed']) ??
    false

  const statusRaw = readString(root, ['status', 'result_status', 'outcome', 'label', 'classification'])
  const status = normalizeStatus(statusRaw, {
    hasDisease: Boolean(possibleDisease && possibleDisease.toLowerCase() !== 'none'),
    hasPest: detectedPests.length > 0,
    expertReview: expertFlag,
    imageQualityIssue,
    uncertainFlag,
  })

  const summary = readString(root, ['summary', 'overview', 'message', 'description'], language)
  const sources = parseSources(root, language)
  const boundingBoxes = parseBoundingBoxes(root)

  return {
    id,
    createdAt,
    imageUrl,
    cropName,
    status,
    statusRaw,
    summary,
    possibleDisease:
      possibleDisease && possibleDisease.toLowerCase() !== 'none' ? possibleDisease : undefined,
    detectedPests,
    symptoms,
    damageAssessment,
    confidence,
    confidenceLabel,
    uncertaintyNote,
    recommendations,
    prevention,
    expertReferralNote,
    expertReviewRecommended:
      expertFlag || status === 'expert_review' || status === 'uncertain',
    sources,
    boundingBoxes,
    raw,
  }
}

export function normalizeHistory(raw: unknown, language: Language): HistoryItem[] {
  let list: unknown[] | undefined
  if (Array.isArray(raw)) {
    list = raw
  } else if (isRecord(raw)) {
    for (const key of ['items', 'history', 'reports', 'analyses', 'results', 'data']) {
      if (Array.isArray(raw[key])) {
        list = raw[key] as unknown[]
        break
      }
    }
  }
  if (!list) return []

  const items: HistoryItem[] = []
  for (const entry of list) {
    if (!isRecord(entry)) continue
    const content = entry[language]
    if (typeof entry.id === 'string' && isRecord(content) && typeof content.title === 'string') {
      const report = normalizeReport(entry,language)
      items.push({id:report.id,createdAt:report.createdAt,cropName:report.cropName,
        primaryFinding:content.title,status:report.status})
      continue
    }
    const id = readString(entry, ['id', 'analysis_id', 'report_id', '_id'])
    if (!id) continue

    const cropName = readString(entry, ['crop_name', 'cropName', 'crop', 'crop_type', 'plant'], language)
    const possibleDisease = readString(
      entry,
      ['possible_disease', 'disease', 'disease_name', 'primary_finding', 'finding', 'label'],
      language
    )
    const pests = readStringList(entry, ['detected_pests', 'pests'], language)
    const primaryFinding = possibleDisease ?? pests[0]

    const statusRaw = readString(entry, ['status', 'result_status', 'outcome', 'classification'])
    const expertFlag = readBoolean(entry, ['expert_review_recommended', 'needs_expert_review']) ?? false
    const uncertainFlag = readBoolean(entry, ['is_uncertain', 'uncertain']) ?? false
    const status = normalizeStatus(statusRaw, {
      hasDisease: Boolean(possibleDisease && possibleDisease.toLowerCase() !== 'none'),
      hasPest: pests.length > 0,
      expertReview: expertFlag,
      imageQualityIssue: false,
      uncertainFlag,
    })

    items.push({
      id,
      createdAt: readString(entry, ['created_at', 'createdAt', 'analyzed_at', 'timestamp', 'date']),
      cropName,
      primaryFinding: primaryFinding && primaryFinding.toLowerCase() !== 'none' ? primaryFinding : undefined,
      status,
      thumbnailUrl: resolveMediaUrl(
        readString(entry, ['thumbnail_url', 'thumbnailUrl', 'image_url', 'imageUrl'])
      ),
    })
  }
  return items
}

export function normalizeHealth(raw: unknown): HealthStatus {
  if (!isRecord(raw)) {
    return { ok: true, status: 'ok', raw }
  }
  const statusStr = readString(raw, ['status', 'state'])?.toLowerCase()
  const ok =
    typeof raw.ok === 'boolean'
      ? raw.ok
      : statusStr
        ? ['ok', 'healthy', 'up', 'ready', 'pass'].includes(statusStr)
        : true
  return {
    ok,
    status: statusStr,
    version: readString(raw, ['version', 'api_version']),
    raw,
  }
}

