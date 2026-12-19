import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import type { RefertiFile, Referto } from '../src/types.ts'
import { validateRefertiFile } from './validation.ts'

const PROJECT_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const DEFAULT_DATA_DIR = join(PROJECT_ROOT, 'data')
const DATA_FILE_NAME = 'referti.json'

/** Errore sollevato quando il file dati esiste ma non è leggibile o non è valido. */
export class DataFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DataFileError'
  }
}

/** Cartella dati: `data/` del progetto, oppure `DIREE_DATA_DIR` se impostata. */
export function getDataDir(): string {
  const override = process.env.DIREE_DATA_DIR
  return override && override.trim() !== '' ? resolve(override) : DEFAULT_DATA_DIR
}

export function getDataFile(): string {
  return join(getDataDir(), DATA_FILE_NAME)
}

function emptyFile(): RefertiFile {
  return { version: '1.0.0', referti: [] }
}

function atomicWrite(filePath: string, content: string): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`
  try {
    writeFileSync(tmpPath, content, 'utf8')
    renameSync(tmpPath, filePath)
  } catch (err) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath)
    } catch {
      // la pulizia del file temporaneo non deve nascondere l'errore originale
    }
    throw err
  }
}

function ensureFile(filePath: string): void {
  if (existsSync(filePath)) return
  atomicWrite(filePath, JSON.stringify(emptyFile(), null, 2))
}

function recoveryHint(filePath: string): string {
  return `Nessun dato è stato modificato: ripristina un backup o correggi «${filePath}» prima di continuare.`
}

/**
 * Legge il file dati. Se il file è corrotto o non valido solleva DataFileError
 * senza restituire una lista vuota, così nessuna scrittura successiva può
 * sovrascrivere i dati originali.
 */
export function readReferti(filePath: string = getDataFile()): RefertiFile {
  ensureFile(filePath)
  const raw = readFileSync(filePath, 'utf8')
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new DataFileError(`Il file dati «${filePath}» contiene JSON non valido. ${recoveryHint(filePath)}`)
  }
  const result = validateRefertiFile(parsed)
  if (!result.ok) {
    throw new DataFileError(
      `Il file dati «${filePath}» non ha una struttura valida (${result.error}). ${recoveryHint(filePath)}`,
    )
  }
  return result.value
}

/** Scrive il file dati in modo atomico (file temporaneo + rename). */
export function writeReferti(file: RefertiFile, filePath: string = getDataFile()): void {
  const result = validateRefertiFile(file)
  if (!result.ok) throw new Error(`Tentativo di salvare dati non validi: ${result.error}`)
  atomicWrite(filePath, JSON.stringify(result.value, null, 2))
}

export function findReferto(id: string, filePath: string = getDataFile()): Referto | undefined {
  return readReferti(filePath).referti.find((r) => r.id === id)
}

/**
 * Copia il file dati corrente in `referti.pre-restore.json` prima di un ripristino.
 * Restituisce il percorso della copia, oppure null se il file dati non esiste ancora.
 */
export function savePreRestoreCopy(filePath: string = getDataFile()): string | null {
  if (!existsSync(filePath)) return null
  const target = join(dirname(filePath), 'referti.pre-restore.json')
  copyFileSync(filePath, target)
  return target
}
