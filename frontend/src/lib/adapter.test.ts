import { describe, expect, it } from 'vitest'
import { normalizeHealth, normalizeHistory, normalizeReport } from './adapter'

describe('normalizeReport', () => {
  it('parses a standard wrapped backend report without fabricating missing fields', () => {
    const raw = {
      data: {
        id: 'rep-101',
        created_at: '2026-12-29T10:15:00Z',
        crop_type: 'rice',
        status: 'possible_disease',
        possible_disease: 'Rice Leaf Blast',
        confidence: 0.78,
        visible_symptoms: ['Spindle-shaped brown lesions'],
        recommendations: ['Avoid excess nitrogen fertilizer'],
        bounding_boxes: [
          { x: 0.1, y: 0.2, width: 0.3, height: 0.4, label: 'Lesion', category: 'disease', confidence: 0.78 },
        ],
      },
    }

    const report = normalizeReport(raw, 'en')
    expect(report.id).toBe('rep-101')
    expect(report.cropName).toBe('rice')
    expect(report.status).toBe('possible_disease')
    expect(report.possibleDisease).toBe('Rice Leaf Blast')
    expect(report.confidence).toBe(0.78)
    expect(report.detectedPests).toEqual([])
    expect(report.boundingBoxes).toHaveLength(1)
    expect(report.boundingBoxes[0].coordSpace).toBe('normalized')
  })

  it('defaults cautiously to uncertain when status is missing and no disease/pest returned', () => {
    const report = normalizeReport({ id: 'rep-102' }, 'ne')
    expect(report.status).toBe('uncertain')
    expect(report.expertReviewRecommended).toBe(true)
    expect(report.boundingBoxes).toEqual([])
    expect(report.confidence).toBeUndefined()
  })

  it('converts percentage confidence (0..100) to ratio (0..1)', () => {
    const report = normalizeReport({ id: 'rep-103', status: 'healthy', confidence: 84 }, 'en')
    expect(report.status).toBe('healthy')
    expect(report.confidence).toBeCloseTo(0.84)
  })

  it('ignores malformed bounding boxes and unsafe URLs', () => {
    const report = normalizeReport(
      {
        id: 'rep-104',
        status: 'possible_pest',
        detected_pests: ['Aphids'],
        bounding_boxes: [
          { x: 0.1, y: 0.2, width: 0, height: 0.3, label: 'Bad' },
          'not-an-object',
        ],
        sources: [
          { title: 'Bad link', url: 'javascript:alert(1)' },
          { title: 'NARC', url: 'https://narc.gov.np/' },
        ],
      },
      'en'
    )
    expect(report.boundingBoxes).toEqual([])
    expect(report.sources[0].url).toBeUndefined()
    expect(report.sources[1].url).toBe('https://narc.gov.np/')
  })

  it('supports bilingual object fields from backend', () => {
    const report = normalizeReport(
      {
        id: 'rep-105',
        status: 'possible_disease',
        possible_disease: { en: 'Late Blight', ne: 'पछौटे डढुवा' },
      },
      'ne'
    )
    expect(report.possibleDisease).toBe('पछौटे डढुवा')
  })
})

describe('normalizeHistory', () => {
  it('parses history arrays and wrapped objects', () => {
    const items = normalizeHistory(
      {
        items: [
          { id: 'h1', crop_type: 'tomato', status: 'healthy', created_at: '2026-12-28T08:00:00Z' },
          { analysis_id: 'h2', crop: 'potato', possible_disease: 'Late Blight' },
        ],
      },
      'en'
    )
    expect(items).toHaveLength(2)
    expect(items[0].id).toBe('h1')
    expect(items[0].status).toBe('healthy')
    expect(items[1].id).toBe('h2')
    expect(items[1].status).toBe('possible_disease')
  })
})

describe('normalizeHealth', () => {
  it('maps healthy/ok and down states accurately', () => {
    expect(normalizeHealth({ status: 'ok' }).ok).toBe(true)
    expect(normalizeHealth({ status: 'error' }).ok).toBe(false)
    expect(normalizeHealth({ ok: false }).ok).toBe(false)
  })
})

it('keeps plant, symptoms and pest evidence when the condition is uncertain', () => {
  const report = normalizeReport({id:'field',status:'uncertain',code:'NONE',plant_status:'possible',
    en:{title:'Leaf damage',evidence:'Holes are visible.',plant:'Cucumber',pest:'Aphid',symptoms:['Holes']},
    scientific_name:'Cucumis sativus',crop_type:'tomato',expert_referral:true},'en')
  expect(report.cropName).toBe('Cucumber')
  expect(report.possibleDisease).toBeUndefined()
  expect(report.detectedPests).toEqual(['Aphid'])
  expect(report.symptoms).toEqual(['Holes'])
  expect(report.expertReviewRecommended).toBe(true)
})

it('maps actual provider failures into the report', () => {
  const raw={
    id:'p1',status:'uncertain',code:'NONE',plant_status:'possible',identified_crop:'Tomato',
    provider:'plantnet',provider_failures:[{provider:'qwen/qwen3.8-27b',reason:'groq_quota'}],
    en:{title:'Possible plant',evidence:'Plant identification succeeded.',plant:'Tomato'},
    ne:{title:'सम्भावित बाली',evidence:'बाली पहिचान सफल भयो।',plant:'गोलभेडा'}
  }
  const report=normalizeReport(raw,'en')
  expect(report.providerFailures).toEqual(['qwen/qwen3.8-27b: groq_quota'])
})
