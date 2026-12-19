import type { Goal, RefertiFile, Referto, Sanzione, Sostituzione } from '../src/types.ts'

export type RefertoInput = Omit<Referto, 'id' | 'created_at' | 'updated_at'>

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string }

const MAX_TEXT = 1000
const MAX_LONG_TEXT = 10000
const MAX_ITEMS = 200
const MAX_SCORE = 999
const MAX_ID = 128

class ValidationError extends Error {}

function fail(message: string): never {
  throw new ValidationError(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function label(path: string, key: string): string {
  return path ? `${path}.${key}` : key
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) fail(`Il campo «${path}» deve essere un oggetto`)
  return value
}

function text(obj: Record<string, unknown>, key: string, path: string, maxLength = MAX_TEXT): string {
  const value = obj[key]
  const name = label(path, key)
  if (typeof value !== 'string') fail(`Il campo «${name}» deve essere una stringa`)
  if (value.length > maxLength) fail(`Il campo «${name}» supera la lunghezza massima di ${maxLength} caratteri`)
  return value
}

function flag(obj: Record<string, unknown>, key: string, path: string): boolean {
  const value = obj[key]
  if (typeof value !== 'boolean') fail(`Il campo «${label(path, key)}» deve essere true o false`)
  return value
}

function count(obj: Record<string, unknown>, key: string, path: string): number {
  const value = obj[key]
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_SCORE) {
    fail(`Il campo «${label(path, key)}» deve essere un numero intero tra 0 e ${MAX_SCORE}`)
  }
  return value
}

function optionalCount(obj: Record<string, unknown>, key: string, path: string): number | null {
  const value = obj[key]
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_SCORE) {
    fail(`Il campo «${label(path, key)}» deve essere null oppure un numero intero tra 0 e ${MAX_SCORE}`)
  }
  return value
}

function list(obj: Record<string, unknown>, key: string, path: string): unknown[] {
  const value = obj[key]
  const name = label(path, key)
  if (!Array.isArray(value)) fail(`Il campo «${name}» deve essere una lista`)
  if (value.length > MAX_ITEMS) fail(`Il campo «${name}» contiene troppi elementi (massimo ${MAX_ITEMS})`)
  return value
}

function parseGoal(value: unknown, path: string): Goal {
  const obj = record(value, path)
  return {
    nome_squadra: text(obj, 'nome_squadra', path),
    squadra_casa: flag(obj, 'squadra_casa', path),
    tempo: text(obj, 'tempo', path),
    minuto: text(obj, 'minuto', path),
    rigore: flag(obj, 'rigore', path),
  }
}

function parseSostituzione(value: unknown, path: string): Sostituzione {
  const obj = record(value, path)
  return {
    nome_squadra: text(obj, 'nome_squadra', path),
    squadra_casa: flag(obj, 'squadra_casa', path),
    tempo: text(obj, 'tempo', path),
    minuto: text(obj, 'minuto', path),
    esce_numero: text(obj, 'esce_numero', path),
    entra_numero: text(obj, 'entra_numero', path),
    esce_nome: text(obj, 'esce_nome', path),
    entra_nome: text(obj, 'entra_nome', path),
  }
}

function parseSanzione(value: unknown, path: string): Sanzione {
  const obj = record(value, path)
  return {
    ammonizione: flag(obj, 'ammonizione', path),
    nome_: text(obj, 'nome_', path),
    numero: text(obj, 'numero', path),
    motivo_macro: text(obj, 'motivo_macro', path),
    motivo_micro: text(obj, 'motivo_micro', path, MAX_LONG_TEXT),
    nome_squadra: text(obj, 'nome_squadra', path),
    squadra_casa: flag(obj, 'squadra_casa', path),
    tempo: text(obj, 'tempo', path),
    minuto: text(obj, 'minuto', path),
    tipo_soggetto: text(obj, 'tipo_soggetto', path),
  }
}

function parseRefertoInput(value: unknown, path = ''): RefertoInput {
  if (!isRecord(value)) {
    fail(path ? `Il campo «${path}» deve essere un oggetto` : 'Il referto deve essere un oggetto JSON')
  }
  return {
    categoria: text(value, 'categoria', path),
    girone: text(value, 'girone', path),
    stagione: text(value, 'stagione', path),
    squadra_di_casa: text(value, 'squadra_di_casa', path),
    squadra_ospite: text(value, 'squadra_ospite', path),
    data: text(value, 'data', path),
    orario: text(value, 'orario', path),
    localita: text(value, 'localita', path),
    gol_casa: count(value, 'gol_casa', path),
    gol_ospite: count(value, 'gol_ospite', path),
    rigori_casa: optionalCount(value, 'rigori_casa', path),
    rigori_ospite: optionalCount(value, 'rigori_ospite', path),
    penalty_shootout: flag(value, 'penalty_shootout', path),
    recupero_1t: text(value, 'recupero_1t', path),
    recupero_2t: text(value, 'recupero_2t', path),
    goals: list(value, 'goals', path).map((item, i) => parseGoal(item, `${label(path, 'goals')}[${i}]`)),
    sostituzioni: list(value, 'sostituzioni', path).map((item, i) =>
      parseSostituzione(item, `${label(path, 'sostituzioni')}[${i}]`),
    ),
    sanzioni: list(value, 'sanzioni', path).map((item, i) => parseSanzione(item, `${label(path, 'sanzioni')}[${i}]`)),
  }
}

function timestamp(obj: Record<string, unknown>, key: string, path: string, fallback: string): string {
  if (obj[key] === undefined) return fallback
  return text(obj, key, path, 64)
}

function parseRefertoRecord(value: unknown, path: string, nowIso: string): Referto {
  const obj = record(value, path)
  const id = text(obj, 'id', path, MAX_ID)
  if (id.trim() === '') fail(`Il campo «${label(path, 'id')}» non può essere vuoto`)
  return {
    ...parseRefertoInput(obj, path),
    id,
    created_at: timestamp(obj, 'created_at', path, nowIso),
    updated_at: timestamp(obj, 'updated_at', path, nowIso),
  }
}

function attempt<T>(parse: () => T): ValidationResult<T> {
  try {
    return { ok: true, value: parse() }
  } catch (err) {
    if (err instanceof ValidationError) return { ok: false, error: err.message }
    throw err
  }
}

/** Valida i campi modificabili di un referto (POST e PUT), scartando le proprietà sconosciute. */
export function validateRefertoInput(value: unknown): ValidationResult<RefertoInput> {
  return attempt(() => parseRefertoInput(value))
}

/** Valida un file referti completo (usato in lettura e nel ripristino dei backup). */
export function validateRefertiFile(
  value: unknown,
  nowIso: string = new Date().toISOString(),
): ValidationResult<RefertiFile> {
  return attempt(() => {
    if (!isRecord(value)) fail('Il file dati deve contenere un oggetto JSON')
    const version = value.version === undefined ? '1.0.0' : text(value, 'version', '', 32)
    const rawReferti = value.referti
    if (!Array.isArray(rawReferti)) fail('Il campo «referti» deve essere una lista')
    const seen = new Set<string>()
    const referti = rawReferti.map((item, i) => {
      const path = `referti[${i}]`
      const parsed = parseRefertoRecord(item, path, nowIso)
      if (seen.has(parsed.id)) fail(`Id duplicato in «${path}.id»: ${parsed.id}`)
      seen.add(parsed.id)
      return parsed
    })
    return { version, referti }
  })
}
