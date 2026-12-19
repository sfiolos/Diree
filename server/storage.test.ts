import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { RefertiFile } from '../src/types.ts'
import {
  DataFileError,
  findReferto,
  getDataDir,
  getDataFile,
  readReferti,
  savePreRestoreCopy,
  writeReferti,
} from './storage.ts'

let dataDir: string
let previousDataDir: string | undefined

function makeReferto(id: string, overrides: Record<string, unknown> = {}) {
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
    recupero_1t: '',
    recupero_2t: '',
    goals: [],
    sostituzioni: [],
    sanzioni: [],
    id,
    created_at: '2025-09-21T12:00:00.000Z',
    updated_at: '2025-09-21T12:00:00.000Z',
    ...overrides,
  }
}

function tmpFiles(): string[] {
  return readdirSync(dataDir).filter((name) => name.endsWith('.tmp'))
}

beforeEach(() => {
  previousDataDir = process.env.DIREE_DATA_DIR
  dataDir = mkdtempSync(join(tmpdir(), 'diree-storage-'))
  process.env.DIREE_DATA_DIR = dataDir
})

afterEach(() => {
  if (previousDataDir === undefined) delete process.env.DIREE_DATA_DIR
  else process.env.DIREE_DATA_DIR = previousDataDir
  rmSync(dataDir, { recursive: true, force: true })
})

describe('storage', () => {
  it('usa DIREE_DATA_DIR se impostata', () => {
    expect(getDataDir()).toBe(dataDir)
    expect(getDataFile()).toBe(join(dataDir, 'referti.json'))
  })

  it('crea il file vuoto al primo accesso', () => {
    const file = readReferti()
    expect(file).toEqual({ version: '1.0.0', referti: [] })
    expect(existsSync(getDataFile())).toBe(true)
    expect(JSON.parse(readFileSync(getDataFile(), 'utf8'))).toEqual({ version: '1.0.0', referti: [] })
  })

  it('scrive e rilegge i referti senza lasciare file temporanei', () => {
    const data: RefertiFile = { version: '1.0.0', referti: [makeReferto('a'), makeReferto('b')] as RefertiFile['referti'] }
    writeReferti(data)
    expect(readReferti()).toEqual(data)
    expect(findReferto('b')?.id).toBe('b')
    expect(findReferto('manca')).toBeUndefined()
    expect(tmpFiles()).toEqual([])
  })

  it('sovrascrive in modo atomico', () => {
    writeReferti({ version: '1.0.0', referti: [makeReferto('a')] as RefertiFile['referti'] })
    writeReferti({ version: '1.0.0', referti: [makeReferto('c', { gol_casa: 5 })] as RefertiFile['referti'] })
    const file = readReferti()
    expect(file.referti.map((r) => r.id)).toEqual(['c'])
    expect(file.referti[0].gol_casa).toBe(5)
    expect(tmpFiles()).toEqual([])
  })

  it('non sovrascrive un file con JSON corrotto e segnala un errore chiaro', () => {
    const corrupt = '{ questo non è json'
    writeFileSync(getDataFile(), corrupt, 'utf8')
    expect(() => readReferti()).toThrow(DataFileError)
    expect(() => readReferti()).toThrow(/JSON non valido/)
    expect(() => readReferti()).toThrow(/Nessun dato è stato modificato/)
    expect(readFileSync(getDataFile(), 'utf8')).toBe(corrupt)
    expect(tmpFiles()).toEqual([])
  })

  it('segnala un file con struttura non valida senza modificarlo', () => {
    const raw = JSON.stringify({ version: '1.0.0', referti: [{ id: 'x' }] })
    writeFileSync(getDataFile(), raw, 'utf8')
    expect(() => readReferti()).toThrow(DataFileError)
    expect(() => readReferti()).toThrow(/referti\[0\]/)
    expect(readFileSync(getDataFile(), 'utf8')).toBe(raw)
  })

  it('rifiuta la scrittura di dati non validi', () => {
    const bad = { version: '1.0.0', referti: [makeReferto('a', { gol_casa: 'due' })] } as unknown as RefertiFile
    expect(() => writeReferti(bad)).toThrow(/dati non validi/)
    expect(existsSync(getDataFile())).toBe(false)
  })

  it('salva una copia di sicurezza prima del ripristino', () => {
    expect(savePreRestoreCopy()).toBeNull()

    writeReferti({ version: '1.0.0', referti: [makeReferto('a')] as RefertiFile['referti'] })
    const copyPath = savePreRestoreCopy()
    expect(copyPath).toBe(join(dataDir, 'referti.pre-restore.json'))
    expect(existsSync(copyPath as string)).toBe(true)
    expect(JSON.parse(readFileSync(copyPath as string, 'utf8')).referti[0].id).toBe('a')
    // il file originale resta al suo posto
    expect(readReferti().referti[0].id).toBe('a')
  })

  it('copia anche un file corrente corrotto prima del ripristino', () => {
    writeFileSync(getDataFile(), 'rovinato', 'utf8')
    const copyPath = savePreRestoreCopy()
    expect(copyPath).toBe(join(dataDir, 'referti.pre-restore.json'))
    expect(readFileSync(copyPath as string, 'utf8')).toBe('rovinato')
  })
})
