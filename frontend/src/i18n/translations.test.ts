import { describe, expect, it } from 'vitest'
import { TRANSLATIONS } from './translations'

describe('bilingual translations', () => {
  it('has identical keys in English and Nepali with non-empty values', () => {
    const enKeys = Object.keys(TRANSLATIONS.en).sort()
    const neKeys = Object.keys(TRANSLATIONS.ne).sort()
    expect(neKeys).toEqual(enKeys)

    for (const key of enKeys) {
      const k = key as keyof typeof TRANSLATIONS.en
      expect(TRANSLATIONS.en[k].trim().length).toBeGreaterThan(0)
      expect(TRANSLATIONS.ne[k].trim().length).toBeGreaterThan(0)
    }
  })

  it('preserves placeholder tokens across languages', () => {
    const placeholderRegex = /\{[a-zA-Z0-9_]+\}/g
    for (const key of Object.keys(TRANSLATIONS.en)) {
      const k = key as keyof typeof TRANSLATIONS.en
      const enTokens = (TRANSLATIONS.en[k].match(placeholderRegex) ?? []).sort()
      const neTokens = (TRANSLATIONS.ne[k].match(placeholderRegex) ?? []).sort()
      expect(neTokens, `Mismatched placeholders for key "${k}"`).toEqual(enTokens)
    }
  })
})
