import { describe, expect, it } from 'vitest'
import { parseText } from './scrape.ts'

const SAMPLE = [
  'CAMPIONATO PRIMA CATEGORIA GIRONE A',
  'GARA JUVENTUS - INTER DATA 21/09/2025 ORARIO 15:00',
  'IMPIANTO COMUNALE LOCALITA TORINO',
  'DURATA DELLA GARA',
  '1 Tempo Regolamentare',
  'Tempo di Gioco 45\' 15:00 15:45',
  "Recupero Indicato 2' 15:45 15:47",
  'Intervallo 1/2 Tempo Regolamentare 15\' 15:47 16:02',
  '2 Tempo Regolamentare',
  'Tempo di Gioco 45\' 16:02 16:47',
  "Recupero Indicato 4' 16:47 16:51",
  "Recupero Aggiuntivo 1' 16:51 16:52",
  'RISULTATO E RETI SEGNATE',
  // Come nei PDF reali l'estratto è in maiuscolo mentre l'intestazione è in forma leggibile.
  'JUVENTUS 2',
  "[1T] 12' (R) [2T] 67'",
  'INTER 1',
  "[2T] 80'",
  '(d.t.r.)',
  'TIRI DI RIGORE',
  'JUVENTUS S S N',
  'INTER S N N',
  'SOSTITUZIONI',
  'TEMPO MINUTO ESCE ENTRA',
  'JUVENTUS',
  "1 Tempo Regolamentare 60' 10 - ROSSI MARIO 9 - BIANCHI LUCA",
  'INTER',
  "2 Tempo Regolamentare 70' 7 - VERDI ANNA 11 - NERI PAOLO",
  'AMMONIZIONE CALCIATORI',
  'TEMPO MINUTO NOME',
  'JUVENTUS',
  "1 Tempo Regolamentare 25' 5 - ROSSI MARIO",
  '[FALLO IMPRUDENTE] commette un fallo',
  'AMMONIZIONE DIRIGENTI',
  'INTER',
  "2 Tempo Regolamentare 55' ALLENATORE - VERDI ANNA",
  '[PROTESTE] protesta con parole',
  'ESPULSIONE CALCIATORI',
  'JUVENTUS',
  "2 Tempo Regolamentare 75' 8 - BIANCHI LUCA",
  '[GRAVE FALLOSITA] condotta violenta',
  'ESPULSIONE DIRIGENTI',
].join('\n')

describe('parseText', () => {
  it('estrae intestazione, risultato, recuperi e rigori', () => {
    const result = parseText(SAMPLE)
    expect(result).toMatchObject({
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
      penalty_shootout: true,
      rigori_casa: 2,
      rigori_ospite: 1,
      recupero_1t: "2'",
      recupero_2t: "4'",
    })
  })

  it('estrae i goal con squadra, tempo, minuto e rigore', () => {
    const result = parseText(SAMPLE)
    expect(result.goals).toEqual([
      { nome_squadra: 'Juventus', squadra_casa: true, tempo: '1T', minuto: '12', rigore: true },
      { nome_squadra: 'Juventus', squadra_casa: true, tempo: '2T', minuto: '67', rigore: false },
      { nome_squadra: 'Inter', squadra_casa: false, tempo: '2T', minuto: '80', rigore: false },
    ])
  })

  it('estrae le sostituzioni normalizzando tempo e nomi', () => {
    const result = parseText(SAMPLE)
    expect(result.sostituzioni).toEqual([
      {
        nome_squadra: 'Juventus',
        squadra_casa: true,
        tempo: '1T',
        minuto: '60',
        esce_numero: '10',
        esce_nome: 'Rossi mario',
        entra_numero: '9',
        entra_nome: 'Bianchi luca',
      },
      {
        nome_squadra: 'Inter',
        squadra_casa: false,
        tempo: '2T',
        minuto: '70',
        esce_numero: '7',
        esce_nome: 'Verdi anna',
        entra_numero: '11',
        entra_nome: 'Neri paolo',
      },
    ])
  })

  it('estrae le sanzioni distinguendo giocatori, dirigenti e ammonizioni/espulsioni', () => {
    const result = parseText(SAMPLE)
    expect(result.sanzioni).toEqual([
      {
        ammonizione: true,
        nome_: 'Rossi mario',
        numero: '5',
        motivo_macro: 'Fallo imprudente',
        motivo_micro: 'Commette un fallo',
        nome_squadra: 'Juventus',
        squadra_casa: true,
        tempo: '1T',
        minuto: '25',
        tipo_soggetto: 'giocatore',
      },
      {
        ammonizione: true,
        nome_: 'Verdi anna',
        numero: '',
        motivo_macro: 'Proteste',
        motivo_micro: 'Protesta con parole',
        nome_squadra: 'Inter',
        squadra_casa: false,
        tempo: '2T',
        minuto: '55',
        tipo_soggetto: 'dirigente',
      },
      {
        ammonizione: false,
        nome_: 'Bianchi luca',
        numero: '8',
        motivo_macro: 'Grave fallosita',
        motivo_micro: 'Condotta violenta',
        nome_squadra: 'Juventus',
        squadra_casa: true,
        tempo: '2T',
        minuto: '75',
        tipo_soggetto: 'giocatore',
      },
    ])
  })

  it('riconosce le squadre anche con nomi che contengono numeri o la lettera S', () => {
    const text = [
      'CAMPIONATO PROMOZIONE GIRONE A',
      'GARA DRO CAVEDINE CALCIO 2022 - SACCO S. GIORGIO DATA 30/08/2026 ORARIO 16:00',
      'RISULTATO E RETI SEGNATE',
      'DRO CAVEDINE CALCIO 2022 1',
      "[2T] 16'",
      'SACCO S. GIORGIO 2',
      "[1T] 30' [2T] 45 + 2' (R)",
      '(d.t.r.)',
      'TIRI DI RIGORE',
      'DRO CAVEDINE CALCIO 2022 S N S N',
      'SACCO S. GIORGIO S S S N',
    ].join('\n')
    const result = parseText(text)
    expect(result).toMatchObject({
      squadra_di_casa: 'Dro cavedine calcio 2022',
      squadra_ospite: 'Sacco s. giorgio',
      gol_casa: 1,
      gol_ospite: 2,
      penalty_shootout: true,
      rigori_casa: 2,
      rigori_ospite: 3,
    })
    expect(result.goals).toEqual([
      { nome_squadra: 'Dro cavedine calcio 2022', squadra_casa: true, tempo: '2T', minuto: '16', rigore: false },
      { nome_squadra: 'Sacco s. giorgio', squadra_casa: false, tempo: '1T', minuto: '30', rigore: false },
      { nome_squadra: 'Sacco s. giorgio', squadra_casa: false, tempo: '2T', minuto: '45+2', rigore: true },
    ])
  })

  it('preferisce il recupero indicato al tempo aggiuntivo e usa il fallback se manca', () => {
    const text = [
      'CAMPIONATO SERIE C/2 CALCIO A 5 GIRONE A',
      'GARA ALTOPIANO PAGANELLA - ALDENO DATA 25/09/2026 ORARIO 21:30',
      'RISULTATO E RETI SEGNATE',
      'ALTOPIANO PAGANELLA 1',
      "[1T] 5'",
      'ALDENO 0',
      'DURATA DELLA GARA',
      '1 Tempo Regolamentare Tempo di Gioco 30\' 21:30 22:00',
      "Tempo Aggiuntivo 2' 22:00 22:02",
      '2 Tempo Regolamentare Tempo di Gioco 30\' 22:12 22:42',
      "Tempo Aggiuntivo 3' 22:42 22:45",
    ].join('\n')
    expect(parseText(text)).toMatchObject({ recupero_1t: "2'", recupero_2t: "3'" })
  })

  it('calcola la stagione anche per le partite di gennaio', () => {
    const text = ['CAMPIONATO SERIE D GIRONE B', 'GARA AQUILA - LEONE DATA 15/01/2026 ORARIO 14:30'].join('\n')
    const result = parseText(text)
    expect(result).toMatchObject({
      categoria: 'Serie d',
      girone: 'B',
      squadra_di_casa: 'Aquila',
      squadra_ospite: 'Leone',
      data: '2026-01-15',
      orario: '14:30',
      stagione: '2025/2026',
    })
  })

  it('restituisce valori vuoti predefiniti per un testo senza sezioni', () => {
    const result = parseText('')
    expect(result).toMatchObject({
      categoria: '',
      girone: '',
      stagione: '',
      squadra_di_casa: '',
      squadra_ospite: '',
      data: '',
      orario: '',
      localita: '',
      gol_casa: 0,
      gol_ospite: 0,
      penalty_shootout: false,
      rigori_casa: null,
      rigori_ospite: null,
      recupero_1t: '',
      recupero_2t: '',
      goals: [],
      sostituzioni: [],
      sanzioni: [],
    })
  })
})
