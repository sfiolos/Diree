import { describe, expect, it } from 'vitest'
import type { RefertiFile, Referto } from '../types.ts'
import { validateRefertiFile } from '../../server/validation.ts'
import { BACKUP_CSV_COLUMNS, parseBackupCsv, serializeBackupCsv } from './backupCsv.ts'

function ref(overrides: Partial<Referto> = {}): Referto {
  return {
    id: 'r1',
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
    recupero_2t: '',
    created_at: '2025-09-21T12:00:00.000Z',
    updated_at: '2025-09-21T12:00:00.000Z',
    goals: [
      { nome_squadra: 'Juventus', squadra_casa: true, tempo: '1T', minuto: '12', rigore: false },
      { nome_squadra: 'Juventus', squadra_casa: true, tempo: '2T', minuto: '65', rigore: true },
      { nome_squadra: 'Inter', squadra_casa: false, tempo: '2T', minuto: '80', rigore: false },
    ],
    sostituzioni: [
      {
        nome_squadra: 'Juventus',
        squadra_casa: true,
        tempo: '2T',
        minuto: '70',
        esce_numero: '10',
        esce_nome: 'Rossi mario',
        entra_numero: '15',
        entra_nome: 'Bianchi luca',
      },
    ],
    sanzioni: [
      {
        ammonizione: true,
        nome_: 'Verdi anna',
        numero: '7',
        motivo_macro: 'Proteste',
        motivo_micro: 'Protesta con parole o gesti',
        nome_squadra: 'Juventus',
        squadra_casa: true,
        tempo: '1T',
        minuto: '20',
        tipo_soggetto: 'giocatore',
      },
      {
        ammonizione: false,
        nome_: 'Neri paolo',
        numero: '',
        motivo_macro: 'Condotta violenta',
        motivo_micro: '',
        nome_squadra: 'Inter',
        squadra_casa: false,
        tempo: '2T',
        minuto: '85',
        tipo_soggetto: 'dirigente',
      },
    ],
    ...overrides,
  }
}

describe('backup CSV', () => {
  it('esporta e reimporta tutti i dati senza perdite', () => {
    const file: RefertiFile = {
      version: '1.0.0',
      referti: [
        ref({
          id: 'r-speciale',
          squadra_di_casa: 'Borgo "Valsugana", A.S.D.',
          localita: 'Borgo\nValsugana (TN)',
          rigori_casa: 4,
          rigori_ospite: 3,
          penalty_shootout: true,
          goals: [
            {
              nome_squadra: 'Borgo "Valsugana", A.S.D.',
              squadra_casa: true,
              tempo: '2T',
              minuto: '45+2',
              rigore: true,
            },
          ],
          sostituzioni: [],
          sanzioni: [
            {
              ammonizione: true,
              nome_: 'D\'Angelo,ità',
              numero: '8',
              motivo_macro: 'Fallo imprudente',
              motivo_micro: 'Interviene in ritardo,\ncon vigore',
              nome_squadra: 'Borgo "Valsugana", A.S.D.',
              squadra_casa: true,
              tempo: '2T',
              minuto: '50',
              tipo_soggetto: 'giocatore',
            },
          ],
        }),
        ref({
          id: 'r2',
          squadra_di_casa: 'Milan',
          squadra_ospite: 'Roma',
          goals: [],
          sostituzioni: [],
          sanzioni: [],
        }),
      ],
    }

    const csv = serializeBackupCsv(file)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv.slice(1).split('\r\n')[0]).toBe(BACKUP_CSV_COLUMNS.join(','))

    const parsed = parseBackupCsv(csv)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const validated = validateRefertiFile(parsed.value)
    expect(validated.ok).toBe(true)
    if (!validated.ok) return
    expect(validated.value).toEqual(file)
  })

  it('riconosce le righe di goal, sostituzioni e sanzioni', () => {
    const csv = serializeBackupCsv({ version: '1.0.0', referti: [ref()] })
    const rows = csv.slice(1).split('\r\n')
    expect(rows).toHaveLength(1 + 1 + 3 + 1 + 2)
    expect(rows[1].startsWith('referto,,r1,')).toBe(true)
    expect(rows[2].startsWith('goal,r1,')).toBe(true)
    expect(rows[5].startsWith('sostituzione,r1,')).toBe(true)
    expect(rows[6].startsWith('sanzione,r1,')).toBe(true)
    expect(rows[7].startsWith('sanzione,r1,')).toBe(true)
  })

  it('rifiuta file vuoti, JSON e CSV che non sono backup di Diree', () => {
    expect(parseBackupCsv('')).toEqual({ ok: false, error: 'Il file CSV è vuoto.' })
    for (const content of [
      '{"version":"1.0.0","referti":[]}',
      'data,categoria,girone,stagione,squadra_di_casa,squadra_ospite,gol_casa,gol_ospite\n2025-09-21,A,B,C,D,E,1,0',
    ]) {
      const parsed = parseBackupCsv(content)
      expect(parsed.ok).toBe(false)
      if (!parsed.ok) expect(parsed.error).toContain('Intestazione non valida')
    }
  })

  it('segnala la riga con errori di tipo o valori non validi', () => {
    const base = serializeBackupCsv({
      version: '1.0.0',
      referti: [ref({ goals: [], sostituzioni: [], sanzioni: [] })],
    })
    const lines = base.split('\r\n')

    const badTipo = [...lines]
    badTipo[1] = 'boh' + badTipo[1].slice('referto'.length)
    const rTipo = parseBackupCsv(badTipo.join('\r\n'))
    expect(rTipo.ok).toBe(false)
    if (!rTipo.ok) expect(rTipo.error).toContain('Riga 2: tipo di riga sconosciuto')

    const badGoal = [...lines]
    const cells = badGoal[1].split(',')
    cells[10] = 'due'
    badGoal[1] = cells.join(',')
    const rGoal = parseBackupCsv(badGoal.join('\r\n'))
    expect(rGoal.ok).toBe(false)
    if (!rGoal.ok) expect(rGoal.error).toContain('gol_casa')

    const badBool = [...lines]
    const bCells = badBool[1].split(',')
    bCells[14] = 'forse'
    badBool[1] = bCells.join(',')
    const rBool = parseBackupCsv(badBool.join('\r\n'))
    expect(rBool.ok).toBe(false)
    if (!rBool.ok) expect(rBool.error).toContain('penalty_shootout')
  })

  it('rifiuta eventi orfani, id duplicati e virgolette non chiuse', () => {
    const csv = serializeBackupCsv({ version: '1.0.0', referti: [ref()] })
    const lines = csv.split('\r\n')

    const orphan = [lines[0], ...lines.slice(2)].join('\r\n')
    const rOrphan = parseBackupCsv(orphan)
    expect(rOrphan.ok).toBe(false)
    if (!rOrphan.ok) expect(rOrphan.error).toContain('non corrisponde a nessun referto')

    const duplicate = serializeBackupCsv({
      version: '1.0.0',
      referti: [ref({ goals: [], sostituzioni: [], sanzioni: [] }), ref({ goals: [], sostituzioni: [], sanzioni: [] })],
    })
    const rDup = parseBackupCsv(duplicate)
    expect(rDup.ok).toBe(false)
    if (!rDup.ok) expect(rDup.error).toContain('id duplicato')

    const unclosed = parseBackupCsv('"campo non chiuso')
    expect(unclosed.ok).toBe(false)
    if (!unclosed.ok) expect(unclosed.error).toContain('virgolette non chiuse')
  })
})
