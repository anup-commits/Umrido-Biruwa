import { describe, expect, it } from 'vitest'
import { EXTRA_CROPS } from './crops'

describe('crop confirmation', () => {
  it('includes cauliflower and cabbage for manual confirmation', () => {
    expect(EXTRA_CROPS.map((crop) => crop.apiValue)).toEqual(
      expect.arrayContaining(['cauliflower', 'cabbage'])
    )
  })
})
