import { describe, expect, it } from 'vitest'
import { formatBytes, validateImageFile } from './image'

describe('image validation helpers', () => {
  it('accepts JPEG, PNG, and WebP files within limit', () => {
    expect(validateImageFile(new File(['abc'], 'leaf.jpg', { type: 'image/jpeg' }))).toBeNull()
    expect(validateImageFile(new File(['abc'], 'leaf.png', { type: 'image/png' }))).toBeNull()
    expect(validateImageFile(new File(['abc'], 'leaf.webp', { type: 'image/webp' }))).toBeNull()
  })

  it('rejects unsupported file formats', () => {
    expect(validateImageFile(new File(['abc'], 'doc.pdf', { type: 'application/pdf' }))).toBe(
      'unsupported_type'
    )
  })

  it('formats byte sizes readably', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2 KB')
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB')
  })
})
