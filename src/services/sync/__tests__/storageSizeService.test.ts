import { describe, expect, it } from 'vitest'
import { formatBytes } from '../storageSizeService'

describe('formatBytes', () => {
  it('picks the best-fitting unit', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1024)).toBe('1.00 KB')
    expect(formatBytes(65845)).toBe('64.3 KB')
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.50 MB')
    expect(formatBytes(3 * 1024 ** 3)).toBe('3.00 GB')
  })
})
