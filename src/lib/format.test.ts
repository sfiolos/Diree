import { describe, expect, it } from 'vitest'
import { formatDate } from './format.ts'

describe('formatDate', () => {
  it('converte una data ISO in giorno/mese/anno', () => {
    expect(formatDate('2026-12-06')).toBe('06/12/2026')
    expect(formatDate('2025-01-09')).toBe('09/01/2025')
  })

  it('lascia invariati valori vuoti o non ISO', () => {
    expect(formatDate('')).toBe('')
    expect(formatDate('non-una-data')).toBe('non-una-data')
  })
})
