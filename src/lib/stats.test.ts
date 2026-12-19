import { describe, expect, it } from 'vitest'
import type { Referto, Sanzione } from '../types.ts'
import {
  computeKeyNumbers,
  formatAverage,
  goalsPerMatchDistribution,
  matchResultDistribution,
  normalizedMinute,
  playerSanctionsByMicroReason,
  sanctionsByInterval,
  sanctionsPerMatchDistribution,
} from './stats.ts'

function ref(overrides: Partial<Referto> = {}): Referto {
  return {
    id: 'r1',
    categoria: '',
    girone: '',
    stagione: '',
    squadra_di_casa: 'Casa',
    squadra_ospite: 'Ospite',
    data: '2025-09-21',
    orario: '',
    localita: '',
    gol_casa: 0,
    gol_ospite: 0,
    rigori_casa: null,
    rigori_ospite: null,
    penalty_shootout: false,
    recupero_1t: '',
    recupero_2t: '',
    created_at: '',
    updated_at: '',
    goals: [],
    sostituzioni: [],
    sanzioni: [],
    ...overrides,
  }
}

function san(overrides: Partial<Sanzione> = {}): Sanzione {
  return {
    ammonizione: true,
    nome_: '',
    numero: '',
    motivo_macro: '',
    motivo_micro: '',
    nome_squadra: '',
    squadra_casa: true,
    tempo: '1T',
    minuto: '10',
    tipo_soggetto: 'giocatore',
    ...overrides,
  }
}

describe('computeKeyNumbers', () => {
  it('conta gol e sanzioni dividendo giocatori e altri soggetti', () => {
    const referti = [
      ref({
        gol_casa: 2,
        gol_ospite: 1,
        sanzioni: [
          san({ ammonizione: true }),
          san({ ammonizione: false }),
          san({ ammonizione: true, tipo_soggetto: 'dirigente' }),
        ],
      }),
      ref({
        sanzioni: [san({ ammonizione: false, tipo_soggetto: 'allenatore' }), san({ ammonizione: true })],
      }),
    ]
    const key = computeKeyNumbers(referti)
    expect(key.matches).toBe(2)
    expect(key.totalGoals).toBe(3)
    expect(key.avgGoals).toBeCloseTo(1.5)
    expect(key.playerYellows).toBe(2)
    expect(key.avgPlayerYellows).toBeCloseTo(1)
    expect(key.playerReds).toBe(1)
    expect(key.avgPlayerReds).toBeCloseTo(0.5)
    expect(key.otherYellows).toBe(1)
    expect(key.avgOtherYellows).toBeCloseTo(0.5)
    expect(key.otherReds).toBe(1)
    expect(key.avgOtherReds).toBeCloseTo(0.5)
  })

  it('restituisce medie nulle senza partite', () => {
    const key = computeKeyNumbers([])
    expect(key.matches).toBe(0)
    expect(key.avgGoals).toBe(0)
    expect(key.avgPlayerYellows).toBe(0)
  })
})

describe('matchResultDistribution', () => {
  it('calcola vittorie casa, ospite e pareggi con percentuali', () => {
    const results = matchResultDistribution([
      ref({ gol_casa: 2, gol_ospite: 1 }),
      ref({ gol_casa: 0, gol_ospite: 1 }),
      ref({ gol_casa: 1, gol_ospite: 1 }),
      ref({ gol_casa: 3, gol_ospite: 0 }),
    ])
    expect(results.map((r) => [r.key, r.value])).toEqual([
      ['vittoria_casa', 2],
      ['vittoria_ospite', 1],
      ['pareggio', 1],
    ])
    expect(results[0].percentage).toBeCloseTo(50)
    expect(results[1].percentage).toBeCloseTo(25)
    expect(results[2].percentage).toBeCloseTo(25)
  })

  it('restituisce zeri senza partite', () => {
    const results = matchResultDistribution([])
    expect(results.every((r) => r.value === 0 && r.percentage === 0)).toBe(true)
  })
})

describe('goalsPerMatchDistribution', () => {
  it('raggruppa per gol totali in ordine crescente', () => {
    const referti = [
      ref({ gol_casa: 2, gol_ospite: 1 }),
      ref({ gol_casa: 0, gol_ospite: 0 }),
      ref({ gol_casa: 1, gol_ospite: 2 }),
      ref({ gol_casa: 1, gol_ospite: 1 }),
    ]
    expect(goalsPerMatchDistribution(referti)).toEqual([
      { goals: 0, matches: 1 },
      { goals: 2, matches: 1 },
      { goals: 3, matches: 2 },
    ])
  })
})

describe('sanctionsPerMatchDistribution', () => {
  it('pesa un rosso come due gialli', () => {
    const referti = [
      ref({ sanzioni: [san({ ammonizione: true }), san({ ammonizione: false })] }),
      ref({ sanzioni: [] }),
      ref({ sanzioni: [san(), san()] }),
    ]
    expect(sanctionsPerMatchDistribution(referti)).toEqual([
      { weightedSanctions: 0, matches: 1 },
      { weightedSanctions: 2, matches: 1 },
      { weightedSanctions: 3, matches: 1 },
    ])
  })
})

describe('normalizedMinute', () => {
  it('interpreta minuti regolamentari e recupero', () => {
    expect(normalizedMinute('1T', '12')).toBe(12)
    expect(normalizedMinute('1T', '45+2')).toBe(47)
    expect(normalizedMinute('2T', '10')).toBe(55)
    expect(normalizedMinute('2T', '45+3')).toBe(93)
  })

  it('restituisce null per minuti non validi', () => {
    expect(normalizedMinute('1T', '')).toBeNull()
    expect(normalizedMinute('1T', 'abc')).toBeNull()
    expect(normalizedMinute('2T', '12+')).toBeNull()
  })
})

describe('sanctionsByInterval', () => {
  it('distribuisce le sanzioni in 19 fasce da 5 minuti con l\u2019ultima aperta', () => {
    const referti = [
      ref({
        sanzioni: [
          san({ tempo: '1T', minuto: '4' }),
          san({ tempo: '1T', minuto: '5' }),
          san({ tempo: '2T', minuto: '0' }),
          san({ tempo: '2T', minuto: '45+3' }),
          san({ tempo: '1T', minuto: '90+5' }),
          san({ tempo: '1T', minuto: 'non valido' }),
        ],
      }),
    ]
    const buckets = sanctionsByInterval(referti)
    expect(buckets).toHaveLength(19)
    expect(buckets[0].label).toBe('0–5')
    expect(buckets[9].label).toBe('45–50')
    expect(buckets[18].label).toBe('90+')
    expect(buckets[0].count).toBe(1)
    expect(buckets[1].count).toBe(1)
    expect(buckets[9].count).toBe(1)
    expect(buckets[18].count).toBe(2)
    expect(buckets[0].percentage).toBeCloseTo(20)
    expect(buckets[18].percentage).toBeCloseTo(40)
    expect(buckets.reduce((sum, b) => sum + b.percentage, 0)).toBeCloseTo(100)
  })

  it('restituisce fasce a zero senza sanzioni', () => {
    const buckets = sanctionsByInterval([])
    expect(buckets).toHaveLength(19)
    expect(buckets.every((b) => b.count === 0 && b.percentage === 0)).toBe(true)
  })
})

describe('playerSanctionsByMicroReason', () => {
  it('conta solo le sanzioni dei giocatori con motivo non vuoto, ordinate per frequenza', () => {
    const referti = [
      ref({
        sanzioni: [
          san({ motivo_micro: 'Fallo imprudente' }),
          san({ motivo_micro: '  Fallo imprudente  ' }),
          san({ motivo_micro: 'Proteste' }),
          san({ motivo_micro: '   ' }),
          san({ motivo_micro: 'Fallo imprudente', tipo_soggetto: 'dirigente' }),
          san({ motivo_micro: 'Fallo imprudente', ammonizione: false }),
        ],
      }),
    ]
    const data = playerSanctionsByMicroReason(referti)
    expect(data).toEqual([
      { label: 'Fallo imprudente', count: 3, percentage: 75 },
      { label: 'Proteste', count: 1, percentage: 25 },
    ])
  })

  it('restituisce una lista vuota senza dati', () => {
    expect(playerSanctionsByMicroReason([ref()])).toEqual([])
  })
})

describe('formatAverage', () => {
  it('formatta con due decimali', () => {
    expect(formatAverage(1.5)).toBe('1.50')
    expect(formatAverage(0)).toBe('0.00')
  })
})
