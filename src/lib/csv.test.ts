import { describe, expect, it } from 'vitest'
import type { Referto } from '../types.ts'
import { toCsv } from './csv.ts'

const HEADER =
  'data,categoria,girone,stagione,squadra_di_casa,squadra_ospite,gol_casa,gol_ospite,rigori_casa,rigori_ospite,penalty_shootout,recupero_1t,recupero_2t,orario,localita'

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
    created_at: '',
    updated_at: '',
    goals: [],
    sostituzioni: [],
    sanzioni: [],
    ...overrides,
  }
}

describe('toCsv', () => {
  it('include il BOM e l\u2019intestazione anche senza referti', () => {
    expect(toCsv([])).toBe(`\uFEFF${HEADER}`)
  })

  it('esporta le colonne nell\u2019ordine previsto e i valori null come celle vuote', () => {
    const csv = toCsv([ref()])
    const lines = csv.split('\r\n')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toBe(`\uFEFF${HEADER}`)
    expect(lines[1]).toBe("2025-09-21,Prima categoria,A,2025/2026,Juventus,Inter,2,1,,,false,2',,15:00,Torino")
  })

  it('racchiude tra virgolette i campi con virgole, virgolette, punto e virgola o a capo', () => {
    const csv = toCsv([
      ref({
        categoria: 'Coppa "Italia"',
        girone: 'A\nB',
        squadra_ospite: 'Inter; Milano',
        localita: 'Reggio, Emilia',
        rigori_casa: 4,
        rigori_ospite: 3,
        penalty_shootout: true,
        recupero_2t: "4'",
      }),
    ])
    const lines = csv.split('\r\n')
    expect(lines[1]).toBe(
      '2025-09-21,"Coppa ""Italia""","A\nB",2025/2026,Juventus,"Inter; Milano",2,1,4,3,true,2\',4\',15:00,"Reggio, Emilia"',
    )
  })

  it('racchiude tra virgolette anche i campi con ritorni carrello', () => {
    const csv = toCsv([ref({ localita: 'Riga1\rRiga2' })])
    const row = csv.slice(csv.indexOf('\r\n') + 2)
    expect(row.endsWith('"Riga1\rRiga2"')).toBe(true)
  })

  it('separa le righe con CRLF', () => {
    const csv = toCsv([ref({ squadra_di_casa: 'A' }), ref({ squadra_di_casa: 'B' })])
    const lines = csv.split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[1]).toContain(',A,')
    expect(lines[2]).toContain(',B,')
  })
})
