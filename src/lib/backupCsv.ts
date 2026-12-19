import type { RefertiFile } from '../types.ts'

// Colonne del file di backup CSV. Ogni referto occupa una riga `referto`,
// seguita da una riga per ciascun goal, sostituzione e sanzione collegata
// tramite `referto_id`. Il formato è un normale CSV (una sola tabella) e
// consente un ripristino completo senza perdere dati annidati.
export const BACKUP_CSV_COLUMNS = [
  'tipo',
  'referto_id',
  'id',
  'data',
  'orario',
  'categoria',
  'girone',
  'stagione',
  'squadra_di_casa',
  'squadra_ospite',
  'gol_casa',
  'gol_ospite',
  'rigori_casa',
  'rigori_ospite',
  'penalty_shootout',
  'recupero_1t',
  'recupero_2t',
  'localita',
  'created_at',
  'updated_at',
  'tempo',
  'minuto',
  'squadra_casa',
  'nome_squadra',
  'rigore',
  'esce_numero',
  'esce_nome',
  'entra_numero',
  'entra_nome',
  'ammonizione',
  'nome_',
  'numero',
  'motivo_macro',
  'motivo_micro',
  'tipo_soggetto',
] as const

export type BackupCsvColumn = (typeof BACKUP_CSV_COLUMNS)[number]

export type BackupCsvParseResult = { ok: true; value: unknown } | { ok: false; error: string }

class BackupCsvError extends Error {}

function fail(message: string): never {
  throw new BackupCsvError(message)
}

function escapeCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  const s = String(value)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function emptyRow(): Record<BackupCsvColumn, string> {
  const row = {} as Record<BackupCsvColumn, string>
  for (const column of BACKUP_CSV_COLUMNS) row[column] = ''
  return row
}

function rowLine(row: Record<BackupCsvColumn, string>): string {
  return BACKUP_CSV_COLUMNS.map((column) => escapeCell(row[column])).join(',')
}

/** Serializza tutti i dati in un unico CSV di backup completo. */
export function serializeBackupCsv(file: RefertiFile): string {
  const lines = [BACKUP_CSV_COLUMNS.join(',')]

  for (const r of file.referti) {
    const base = emptyRow()
    base.tipo = 'referto'
    base.id = r.id
    base.data = r.data
    base.orario = r.orario
    base.categoria = r.categoria
    base.girone = r.girone
    base.stagione = r.stagione
    base.squadra_di_casa = r.squadra_di_casa
    base.squadra_ospite = r.squadra_ospite
    base.gol_casa = String(r.gol_casa)
    base.gol_ospite = String(r.gol_ospite)
    base.rigori_casa = r.rigori_casa === null ? '' : String(r.rigori_casa)
    base.rigori_ospite = r.rigori_ospite === null ? '' : String(r.rigori_ospite)
    base.penalty_shootout = String(r.penalty_shootout)
    base.recupero_1t = r.recupero_1t
    base.recupero_2t = r.recupero_2t
    base.localita = r.localita
    base.created_at = r.created_at
    base.updated_at = r.updated_at
    lines.push(rowLine(base))

    for (const g of r.goals) {
      const row = emptyRow()
      row.tipo = 'goal'
      row.referto_id = r.id
      row.tempo = g.tempo
      row.minuto = g.minuto
      row.squadra_casa = String(g.squadra_casa)
      row.nome_squadra = g.nome_squadra
      row.rigore = String(g.rigore)
      lines.push(rowLine(row))
    }

    for (const s of r.sostituzioni) {
      const row = emptyRow()
      row.tipo = 'sostituzione'
      row.referto_id = r.id
      row.tempo = s.tempo
      row.minuto = s.minuto
      row.squadra_casa = String(s.squadra_casa)
      row.nome_squadra = s.nome_squadra
      row.esce_numero = s.esce_numero
      row.esce_nome = s.esce_nome
      row.entra_numero = s.entra_numero
      row.entra_nome = s.entra_nome
      lines.push(rowLine(row))
    }

    for (const s of r.sanzioni) {
      const row = emptyRow()
      row.tipo = 'sanzione'
      row.referto_id = r.id
      row.tempo = s.tempo
      row.minuto = s.minuto
      row.squadra_casa = String(s.squadra_casa)
      row.nome_squadra = s.nome_squadra
      row.ammonizione = String(s.ammonizione)
      row.nome_ = s.nome_
      row.numero = s.numero
      row.motivo_macro = s.motivo_macro
      row.motivo_micro = s.motivo_micro
      row.tipo_soggetto = s.tipo_soggetto
      lines.push(rowLine(row))
    }
  }

  // BOM per aprire correttamente il file con Excel
  return '\uFEFF' + lines.join('\r\n')
}

/** Parser CSV conforme a RFC 4180 (virgolette, virgole e a capo nei campi). */
function parseCsvRecords(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let afterQuote = false
  let i = 0

  const endField = () => {
    row.push(field)
    field = ''
    afterQuote = false
  }
  const endRow = () => {
    endField()
    rows.push(row)
    row = []
  }

  while (i < src.length) {
    const ch = src[i]

    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        inQuotes = false
        afterQuote = true
        i += 1
        continue
      }
      field += ch
      i += 1
      continue
    }

    if (ch === '"') {
      if (field.length === 0 && !afterQuote) {
        inQuotes = true
        i += 1
        continue
      }
      fail('virgolette non valide in un campo CSV.')
    }

    if (ch === ',') {
      endField()
      i += 1
      continue
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1
      endRow()
      i += 1
      continue
    }

    if (afterQuote) fail('caratteri non validi dopo la chiusura delle virgolette.')
    field += ch
    i += 1
  }

  if (inQuotes) fail('virgolette non chiuse in un campo CSV.')
  if (field.length > 0 || row.length > 0 || afterQuote) endRow()
  return rows
}

function integerCell(raw: string, field: string, rowNo: number): number {
  const text = raw.trim()
  if (!/^-?\d+$/.test(text)) fail(`Riga ${rowNo}: il campo «${field}» deve essere un numero intero.`)
  return Number(text)
}

function optionalIntegerCell(raw: string, field: string, rowNo: number): number | null {
  if (raw.trim() === '') return null
  return integerCell(raw, field, rowNo)
}

function booleanCell(raw: string, field: string, rowNo: number): boolean {
  const text = raw.trim().toLowerCase()
  if (text === 'true') return true
  if (text === 'false') return false
  fail(`Riga ${rowNo}: il campo «${field}» deve essere true o false.`)
}

interface DraftReferto {
  data: Record<string, unknown>
  goals: unknown[]
  sostituzioni: unknown[]
  sanzioni: unknown[]
}

/**
 * Ricostruisce la struttura dati completa da un backup CSV.
 * Il risultato va comunque validato con `validateRefertiFile` prima di salvarlo.
 */
export function parseBackupCsv(csv: string): BackupCsvParseResult {
  try {
    const trimmed = (csv.charCodeAt(0) === 0xfeff ? csv.slice(1) : csv).trimStart()
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return { ok: false, error: 'Intestazione non valida: il file non è un backup CSV di Diree.' }
    }
    const rows = parseCsvRecords(csv)
    if (rows.length === 0) return { ok: false, error: 'Il file CSV è vuoto.' }

    const header = rows[0].map((h) => h.trim())
    if (
      header.length !== BACKUP_CSV_COLUMNS.length ||
      header.some((h, i) => h !== BACKUP_CSV_COLUMNS[i])
    ) {
      return { ok: false, error: 'Intestazione non valida: il file non è un backup CSV di Diree.' }
    }

    const drafts: DraftReferto[] = []
    const byId = new Map<string, DraftReferto>()

    for (let idx = 1; idx < rows.length; idx++) {
      const rowNo = idx + 1
      const cells = rows[idx]
      if (cells.every((c) => c.trim() === '')) continue
      if (cells.length !== BACKUP_CSV_COLUMNS.length) {
        fail(
          `Riga ${rowNo}: numero di colonne errato (attese ${BACKUP_CSV_COLUMNS.length}, trovate ${cells.length}).`,
        )
      }

      const row = {} as Record<BackupCsvColumn, string>
      for (let c = 0; c < BACKUP_CSV_COLUMNS.length; c++) {
        row[BACKUP_CSV_COLUMNS[c]] = cells[c]
      }

      const tipo = row.tipo.trim().toLowerCase()

      if (tipo === 'referto') {
        const id = row.id
        if (id.trim() === '') fail(`Riga ${rowNo}: il campo «id» non può essere vuoto.`)
        if (byId.has(id)) fail(`Riga ${rowNo}: id duplicato «${id}».`)

        const data: Record<string, unknown> = {
          categoria: row.categoria,
          girone: row.girone,
          stagione: row.stagione,
          squadra_di_casa: row.squadra_di_casa,
          squadra_ospite: row.squadra_ospite,
          data: row.data,
          orario: row.orario,
          localita: row.localita,
          gol_casa: integerCell(row.gol_casa, 'gol_casa', rowNo),
          gol_ospite: integerCell(row.gol_ospite, 'gol_ospite', rowNo),
          rigori_casa: optionalIntegerCell(row.rigori_casa, 'rigori_casa', rowNo),
          rigori_ospite: optionalIntegerCell(row.rigori_ospite, 'rigori_ospite', rowNo),
          penalty_shootout: booleanCell(row.penalty_shootout, 'penalty_shootout', rowNo),
          recupero_1t: row.recupero_1t,
          recupero_2t: row.recupero_2t,
          id,
        }
        // Se i timestamp mancano, la validazione assegnerà l'istante corrente.
        if (row.created_at !== '') data.created_at = row.created_at
        if (row.updated_at !== '') data.updated_at = row.updated_at

        const draft: DraftReferto = { data, goals: [], sostituzioni: [], sanzioni: [] }
        drafts.push(draft)
        byId.set(id, draft)
        continue
      }

      if (tipo === 'goal' || tipo === 'sostituzione' || tipo === 'sanzione') {
        const parentId = row.referto_id
        if (parentId.trim() === '') {
          fail(`Riga ${rowNo}: il campo «referto_id» è obbligatorio per le righe «${tipo}».`)
        }
        const parent = byId.get(parentId)
        if (!parent) fail(`Riga ${rowNo}: referto_id «${parentId}» non corrisponde a nessun referto.`)

        const nomeSquadra = row.nome_squadra
        const squadraCasa = booleanCell(row.squadra_casa, 'squadra_casa', rowNo)
        const tempo = row.tempo
        const minuto = row.minuto

        if (tipo === 'goal') {
          parent.goals.push({
            nome_squadra: nomeSquadra,
            squadra_casa: squadraCasa,
            tempo,
            minuto,
            rigore: booleanCell(row.rigore, 'rigore', rowNo),
          })
        } else if (tipo === 'sostituzione') {
          parent.sostituzioni.push({
            nome_squadra: nomeSquadra,
            squadra_casa: squadraCasa,
            tempo,
            minuto,
            esce_numero: row.esce_numero,
            entra_numero: row.entra_numero,
            esce_nome: row.esce_nome,
            entra_nome: row.entra_nome,
          })
        } else {
          parent.sanzioni.push({
            ammonizione: booleanCell(row.ammonizione, 'ammonizione', rowNo),
            nome_: row.nome_,
            numero: row.numero,
            motivo_macro: row.motivo_macro,
            motivo_micro: row.motivo_micro,
            nome_squadra: nomeSquadra,
            squadra_casa: squadraCasa,
            tempo,
            minuto,
            tipo_soggetto: row.tipo_soggetto,
          })
        }
        continue
      }

      fail(`Riga ${rowNo}: tipo di riga sconosciuto «${row.tipo}».`)
    }

    return {
      ok: true,
      value: {
        version: '1.0.0',
        referti: drafts.map((d) => ({
          ...d.data,
          goals: d.goals,
          sostituzioni: d.sostituzioni,
          sanzioni: d.sanzioni,
        })),
      },
    }
  } catch (err) {
    if (err instanceof BackupCsvError) return { ok: false, error: err.message }
    throw err
  }
}
