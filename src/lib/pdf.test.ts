import { describe, expect, it } from 'vitest'
import { PDFParse } from 'pdf-parse'
import type { Referto } from '../types.ts'
import { buildMatchesPdf, buildStatsPdf } from './pdf.ts'

function ref(overrides: Partial<Referto> = {}): Referto {
  return {
    id: 'r1',
    categoria: 'Promozione',
    girone: 'A',
    stagione: '2026/2027',
    squadra_di_casa: 'Borgo',
    squadra_ospite: 'Sacco s. giorgio',
    data: '2026-12-06',
    orario: '14:30',
    localita: 'Borgo valsugana (TN)',
    gol_casa: 2,
    gol_ospite: 1,
    rigori_casa: null,
    rigori_ospite: null,
    penalty_shootout: false,
    recupero_1t: "1'",
    recupero_2t: "4'",
    created_at: '2026-12-06T18:00:00.000Z',
    updated_at: '2026-12-06T18:00:00.000Z',
    goals: [
      { nome_squadra: 'Borgo', squadra_casa: true, tempo: '1T', minuto: '12', rigore: false },
      { nome_squadra: 'Sacco s. giorgio', squadra_casa: false, tempo: '2T', minuto: '60', rigore: true },
      { nome_squadra: 'Borgo', squadra_casa: true, tempo: '2T', minuto: '88', rigore: false },
    ],
    sostituzioni: [
      {
        nome_squadra: 'Borgo',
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
        motivo_micro: 'Protesta con parole',
        nome_squadra: 'Borgo',
        squadra_casa: true,
        tempo: '2T',
        minuto: '55',
        tipo_soggetto: 'giocatore',
      },
      {
        ammonizione: false,
        nome_: 'Neri paolo',
        numero: '',
        motivo_macro: 'Condotta violenta',
        motivo_micro: '',
        nome_squadra: 'Sacco s. giorgio',
        squadra_casa: false,
        tempo: '2T',
        minuto: '80',
        tipo_soggetto: 'dirigente',
      },
    ],
    ...overrides,
  }
}

async function pdfText(doc: { output: (type: 'arraybuffer') => ArrayBuffer }): Promise<string> {
  const parser = new PDFParse({ data: new Uint8Array(doc.output('arraybuffer')) })
  const result = await parser.getText()
  return result.text
}

describe('buildMatchesPdf', () => {
  it('genera un PDF sintetico con data, partita, risultato e categoria', async () => {
    const doc = buildMatchesPdf(
      [ref(), ref({ squadra_di_casa: 'Pergine calcio', squadra_ospite: 'Molveno', gol_casa: 1, gol_ospite: 5, data: '2026-10-18' })],
      'minimal',
    )
    expect(doc.getNumberOfPages()).toBe(1)
    const text = await pdfText(doc)
    expect(text).toContain('Elenco sintetico')
    expect(text).toContain('06/12/2026')
    expect(text).toContain('Borgo - Sacco s. giorgio')
    expect(text).toContain('2 - 1')
    expect(text).toContain('18/10/2026')
    expect(text).toContain('Pergine calcio - Molveno')
    expect(text).toContain('1 - 5')
    expect(text).toContain('Promozione')
  })

  it('genera un PDF completo con goal, sostituzioni e sanzioni di ogni referto', async () => {
    const doc = buildMatchesPdf([ref()], 'full')
    const text = await pdfText(doc)
    expect(text).toContain('Referti completi')
    expect(text).toContain('Borgo 2 - 1 Sacco s. giorgio')
    expect(text).toContain('06/12/2026')
    expect(text).toContain('Goal')
    expect(text).toContain('Sostituzioni')
    expect(text).toContain('Sanzioni')
    expect(text).toContain('Rossi mario')
    expect(text).toContain('Verdi anna')
    expect(text).toContain('Proteste')
    expect(text).toContain('Neri paolo')
    expect(text).toContain('Sì')
    expect(text).not.toContain('Rigori')
  })

  it('gestisce più referti su più pagine e i rigori', async () => {
    const many = Array.from({ length: 18 }, (_, i) =>
      ref({
        id: `r${i}`,
        data: `2026-09-${String((i % 28) + 1).padStart(2, '0')}`,
        penalty_shootout: i === 0,
        rigori_casa: i === 0 ? 4 : null,
        rigori_ospite: i === 0 ? 3 : null,
      }),
    )
    const doc = buildMatchesPdf(many, 'full')
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
    const text = await pdfText(doc)
    expect(text).toMatch(/Pagina 1 di \d+/)
    expect(text).toContain('Rigori: 4 - 3')
  })
})

describe('buildStatsPdf', () => {
  it('include partite selezionate, numeri chiave, figure e grafici', async () => {
    const referti = [
      ref(),
      ref({
        id: 'r2',
        squadra_di_casa: 'Pergine calcio',
        squadra_ospite: 'Molveno',
        gol_casa: 1,
        gol_ospite: 5,
        data: '2026-10-18',
        goals: [],
        sostituzioni: [],
        sanzioni: [
          {
            ammonizione: true,
            nome_: 'Bianchi luca',
            numero: '4',
            motivo_macro: 'Fallo imprudente',
            motivo_micro: 'Fallo imprudente',
            nome_squadra: 'Pergine calcio',
            squadra_casa: true,
            tempo: '1T',
            minuto: '20',
            tipo_soggetto: 'giocatore',
          },
        ],
      }),
    ]
    const doc = buildStatsPdf(referti)
    const text = await pdfText(doc)
    expect(text).toContain('Statistiche')
    expect(text).toContain('Partite selezionate')
    expect(text).toContain('06/12/2026')
    expect(text).toContain('Pergine calcio - Molveno')
    expect(text).toContain('Numeri chiave')
    expect(text).toContain('Numero di partite')
    expect(text).toContain('Media gol / partita')
    expect(text).toContain('Distribuzione esiti partita')
    expect(text).toContain('Vittoria casa')
    expect(text).toContain('Gol per partita')
    expect(text).toContain('Sanzioni per partita')
    expect(text).toContain('Sanzioni per intervallo di 5 minuti')
    expect(text).toContain('Ammonizioni calciatori per motivo')
    expect(text).toContain('Protesta con parole')
    expect(text).toContain('33.3%')
    expect(text).toContain('90+')
    expect(text).toMatch(/Pagina 1 di \d+/)
  })

  it('gestisce molte motivazioni andando su più pagine', async () => {
    const referti = Array.from({ length: 30 }, (_, i) =>
      ref({
        id: `r${i}`,
        sanzioni: [
          {
            ammonizione: true,
            nome_: `Giocatore ${i}`,
            numero: '9',
            motivo_macro: 'Motivo',
            motivo_micro: `Motivazione numero ${i} con una descrizione piuttosto lunga da mandare a capo`,
            nome_squadra: 'Borgo',
            squadra_casa: true,
            tempo: '1T',
            minuto: '30',
            tipo_soggetto: 'giocatore',
          },
        ],
      }),
    )
    const doc = buildStatsPdf(referti)
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
    const text = await pdfText(doc)
    expect(text).toContain('Motivazione numero 29')
    expect(text).toMatch(/Pagina \d+ di \d+/)
  })
})
