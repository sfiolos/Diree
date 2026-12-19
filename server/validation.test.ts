import { describe, expect, it } from 'vitest'
import { validateRefertoInput, validateRefertiFile } from './validation.ts'

function validInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    categoria: 'Prima categoria',
    girone: 'A',
    stagione: '2025/2026',
    squadra_di_casa: 'Juventus',
    squadra_ospite: 'Inter',
    data: '2025-09-21',
    orario: '15:00',
    localita: 'Torino',
    gol_casa: 2,
    gol_ospite: 1,
    rigori_casa: null,
    rigori_ospite: null,
    penalty_shootout: false,
    recupero_1t: "2'",
    recupero_2t: "4'",
    goals: [{ nome_squadra: 'Juventus', squadra_casa: true, tempo: '1T', minuto: '12', rigore: false }],
    sostituzioni: [
      {
        nome_squadra: 'Juventus',
        squadra_casa: true,
        tempo: '2T',
        minuto: '60',
        esce_numero: '10',
        entra_numero: '9',
        esce_nome: 'Rossi',
        entra_nome: 'Bianchi',
      },
    ],
    sanzioni: [
      {
        ammonizione: true,
        nome_: 'Rossi',
        numero: '10',
        motivo_macro: 'Fallo',
        motivo_micro: 'Imprudente',
        nome_squadra: 'Juventus',
        squadra_casa: true,
        tempo: '1T',
        minuto: '25',
        tipo_soggetto: 'giocatore',
      },
    ],
    ...overrides,
  }
}

function validRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...validInput(),
    id: 'r-1',
    created_at: '2025-09-21T12:00:00.000Z',
    updated_at: '2025-09-21T12:00:00.000Z',
    ...overrides,
  }
}

describe('validateRefertoInput', () => {
  it('accetta un referto valido e scarta le proprietà sconosciute', () => {
    const result = validateRefertoInput({ ...validInput(), id: 'scelto', evil: true, goals: [{ ...(validInput().goals as object[])[0], extra: 1 }] })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.squadra_di_casa).toBe('Juventus')
    expect(result.value.gol_casa).toBe(2)
    expect('id' in result.value).toBe(false)
    expect('evil' in result.value).toBe(false)
    expect('extra' in result.value.goals[0]).toBe(false)
  })

  it('accetta i rigori valorizzati', () => {
    const result = validateRefertoInput(validInput({ penalty_shootout: true, rigori_casa: 4, rigori_ospite: 3 }))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.rigori_casa).toBe(4)
    expect(result.value.rigori_ospite).toBe(3)
  })

  it.each([null, [], 'testo', 42])('rifiuta un corpo non oggetto: %j', (body) => {
    const result = validateRefertoInput(body)
    expect(result.ok).toBe(false)
  })

  it.each([
    ['squadra_di_casa', 5],
    ['categoria', null],
    ['gol_casa', -1],
    ['gol_casa', 1.5],
    ['gol_casa', '2'],
    ['gol_ospite', 1000],
    ['rigori_casa', -1],
    ['rigori_casa', '2'],
    ['penalty_shootout', 'yes'],
    ['goals', {}],
    ['sostituzioni', 'nessuna'],
    ['sanzioni', null],
  ])('rifiuta il campo non valido %s = %j', (field, value) => {
    const result = validateRefertoInput(validInput({ [field]: value }))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain(field)
  })

  it('segnala i campi mancanti', () => {
    const body = validInput()
    delete body.squadra_ospite
    const result = validateRefertoInput(body)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('squadra_ospite')
  })

  it('segnala il percorso degli errori negli elementi annidati', () => {
    const goals = [{ ...(validInput().goals as object[])[0], minuto: 12 }]
    const result = validateRefertoInput(validInput({ goals }))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('goals[0].minuto')

    const sanzioni = [
      ...(validInput().sanzioni as object[]),
      { ...(validInput().sanzioni as object[])[0], ammonizione: 'si' },
    ]
    const result2 = validateRefertoInput(validInput({ sanzioni }))
    expect(result2.ok).toBe(false)
    if (!result2.ok) expect(result2.error).toContain('sanzioni[1].ammonizione')
  })

  it('rifiuta liste troppo grandi', () => {
    const goal = (validInput().goals as object[])[0]
    const goals = Array.from({ length: 201 }, () => goal)
    const result = validateRefertoInput(validInput({ goals }))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('troppi elementi')
  })

  it('rifiuta testi oltre il limite', () => {
    const result = validateRefertoInput(validInput({ localita: 'x'.repeat(1001) }))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('localita')
  })
})

describe('validateRefertiFile', () => {
  const NOW = '2026-01-01T00:00:00.000Z'

  it('accetta un file valido, applica i valori predefiniti e scarta i campi sconosciuti', () => {
    const record = validRecord({ extra: 'x' })
    delete record.created_at
    delete record.updated_at
    const result = validateRefertiFile({ referti: [record] }, NOW)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.version).toBe('1.0.0')
    expect(result.value.referti).toHaveLength(1)
    expect(result.value.referti[0].id).toBe('r-1')
    expect(result.value.referti[0].created_at).toBe(NOW)
    expect(result.value.referti[0].updated_at).toBe(NOW)
    expect('extra' in result.value.referti[0]).toBe(false)
  })

  it('accetta una lista vuota', () => {
    const result = validateRefertiFile({ version: '1.0.0', referti: [] })
    expect(result.ok).toBe(true)
  })

  it.each([null, [], 'testo', {}, { referti: 'no' }, { version: 3, referti: [] }])('rifiuta una struttura non valida: %j', (value) => {
    const result = validateRefertiFile(value)
    expect(result.ok).toBe(false)
  })

  it('rifiuta record senza id, con id vuoto o con id duplicato', () => {
    const noId = validRecord()
    delete noId.id
    expect(validateRefertiFile({ referti: [noId] }).ok).toBe(false)

    const emptyId = validateRefertiFile({ referti: [validRecord({ id: '  ' })] })
    expect(emptyId.ok).toBe(false)
    if (!emptyId.ok) expect(emptyId.error).toContain('id')

    const duplicate = validateRefertiFile({ referti: [validRecord(), validRecord()] })
    expect(duplicate.ok).toBe(false)
    if (!duplicate.ok) expect(duplicate.error).toContain('referti[1].id')
  })

  it('segnala il percorso degli errori nei record', () => {
    const result = validateRefertiFile({ referti: [validRecord(), validRecord({ id: 'r-2', gol_casa: 'due' })] }, NOW)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('referti[1].gol_casa')
  })
})
