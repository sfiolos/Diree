import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Referto } from '../src/types.ts'
import { parseBackupCsv, serializeBackupCsv } from '../src/lib/backupCsv.ts'
import { createApp } from './app.ts'
import { getDataFile } from './storage.ts'
import { validateRefertiFile } from './validation.ts'

let server: Server
let baseUrl: string
let dataDir: string
let previousDataDir: string | undefined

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
    recupero_1t: '',
    recupero_2t: '',
    goals: [],
    sostituzioni: [],
    sanzioni: [],
    ...overrides,
  }
}

function validRecord(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...validInput(),
    id,
    created_at: '2025-09-21T12:00:00.000Z',
    updated_at: '2025-09-21T12:00:00.000Z',
    ...overrides,
  }
}

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function putJson(path: string, body: unknown): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function createReferto(overrides: Record<string, unknown> = {}): Promise<Referto> {
  const res = await postJson('/api/referti', validInput(overrides))
  expect(res.status).toBe(201)
  return (await res.json()) as Referto
}

async function listReferti(): Promise<Referto[]> {
  const res = await fetch(`${baseUrl}/api/referti`)
  expect(res.status).toBe(200)
  return (await res.json()) as Referto[]
}

function fileForm(field: string, filename: string, content: string | Uint8Array): FormData {
  const form = new FormData()
  form.append(field, new Blob([content]), filename)
  return form
}

beforeAll(async () => {
  const app = createApp({
    distDir: null,
    // Nei test il "PDF" è un oggetto JSON con i campi già estratti.
    extractPdf: async (buffer) => JSON.parse(buffer.toString('utf8')),
  })
  server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', () => resolve()))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
})

beforeEach(() => {
  previousDataDir = process.env.DIREE_DATA_DIR
  dataDir = mkdtempSync(join(tmpdir(), 'diree-app-'))
  process.env.DIREE_DATA_DIR = dataDir
})

afterEach(() => {
  if (previousDataDir === undefined) delete process.env.DIREE_DATA_DIR
  else process.env.DIREE_DATA_DIR = previousDataDir
  rmSync(dataDir, { recursive: true, force: true })
})

describe('API referti', () => {
  it('GET /api/referti crea il file e restituisce una lista vuota', async () => {
    expect(await listReferti()).toEqual([])
    expect(existsSync(getDataFile())).toBe(true)
  })

  it('POST /api/referti crea un referto valido e lo salva', async () => {
    const before = Date.now()
    const created = await createReferto()
    expect(typeof created.id).toBe('string')
    expect(created.id.length).toBeGreaterThan(10)
    expect(Date.parse(created.created_at)).toBeGreaterThanOrEqual(before - 1000)
    expect(created.created_at).toBe(created.updated_at)
    expect(created.gol_casa).toBe(2)

    const list = await listReferti()
    expect(list).toEqual([created])

    const single = await fetch(`${baseUrl}/api/referti/${created.id}`)
    expect(single.status).toBe(200)
    expect(await single.json()).toEqual(created)

    const onDisk = JSON.parse(readFileSync(getDataFile(), 'utf8'))
    expect(onDisk.referti).toHaveLength(1)
  })

  it('POST /api/referti ignora id e campi extra inviati dal client', async () => {
    const created = await createReferto({ id: 'scelto', created_at: '1999-01-01T00:00:00.000Z', evil: true })
    expect(created.id).not.toBe('scelto')
    expect(created.created_at).not.toBe('1999-01-01T00:00:00.000Z')
    expect('evil' in created).toBe(false)
  })

  it('POST /api/referti rifiuta input non valido senza scrivere', async () => {
    const res = await postJson('/api/referti', validInput({ gol_casa: -1 }))
    expect(res.status).toBe(400)
    const body = (await res.json()) as { error: string }
    expect(body.error).toContain('gol_casa')
    expect(await listReferti()).toEqual([])

    const missing = validInput()
    delete missing.squadra_di_casa
    const res2 = await postJson('/api/referti', missing)
    expect(res2.status).toBe(400)
    expect(((await res2.json()) as { error: string }).error).toContain('squadra_di_casa')

    const badJson = await fetch(`${baseUrl}/api/referti`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ rotto',
    })
    expect(badJson.status).toBe(400)
    expect(((await badJson.json()) as { error: string }).error).toBe('Richiesta non valida')
  })

  it('PUT /api/referti/:id aggiorna, conserva id e created_at e ignora campi extra', async () => {
    const created = await createReferto()
    const res = await putJson(`/api/referti/${created.id}`, {
      ...validInput({ gol_casa: 4, squadra_di_casa: 'Juve' }),
      id: 'altro',
      created_at: '1999-01-01T00:00:00.000Z',
      evil: true,
    })
    expect(res.status).toBe(200)
    const updated = (await res.json()) as Referto
    expect(updated.id).toBe(created.id)
    expect(updated.created_at).toBe(created.created_at)
    expect(updated.gol_casa).toBe(4)
    expect(updated.squadra_di_casa).toBe('Juve')
    expect('evil' in updated).toBe(false)
    expect(await listReferti()).toEqual([updated])

    const invalid = await putJson(`/api/referti/${created.id}`, validInput({ gol_ospite: 'tre' }))
    expect(invalid.status).toBe(400)
    expect((await listReferti())[0].gol_ospite).toBe(1)

    const notFound = await putJson('/api/referti/non-esiste', validInput())
    expect(notFound.status).toBe(404)
  })

  it('DELETE /api/referti/:id elimina e risponde 404 se assente', async () => {
    const created = await createReferto()
    const del = await fetch(`${baseUrl}/api/referti/${created.id}`, { method: 'DELETE' })
    expect(del.status).toBe(204)
    expect(await listReferti()).toEqual([])

    const again = await fetch(`${baseUrl}/api/referti/${created.id}`, { method: 'DELETE' })
    expect(again.status).toBe(404)
    expect(await again.json()).toEqual({ error: 'Referto non trovato' })
  })

  it('restituisce 404 JSON per referti e endpoint sconosciuti', async () => {
    const missing = await fetch(`${baseUrl}/api/referti/non-esiste`)
    expect(missing.status).toBe(404)
    expect(await missing.json()).toEqual({ error: 'Referto non trovato' })

    const unknown = await fetch(`${baseUrl}/api/sconosciuto`)
    expect(unknown.status).toBe(404)
    expect(await unknown.json()).toEqual({ error: 'Endpoint non trovato' })
  })
})

describe('API backup', () => {
  it('GET /api/backup esporta il file completo in CSV', async () => {
    await createReferto({ squadra_di_casa: 'Juventus' })
    await createReferto({ squadra_di_casa: 'Milan' })
    const res = await fetch(`${baseUrl}/api/backup`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/csv')
    expect(res.headers.get('content-disposition')).toMatch(/attachment; filename="diree-backup-\d{4}-\d{2}-\d{2}\.csv"/)
    const body = await res.text()
    const parsed = parseBackupCsv(body)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const validated = validateRefertiFile(parsed.value)
    expect(validated.ok).toBe(true)
    if (!validated.ok) return
    expect(validated.value.referti.map((r) => r.squadra_di_casa)).toEqual(['Juventus', 'Milan'])
  })

  it('POST /api/backup ripristina un backup CSV valido e salva la copia di sicurezza', async () => {
    const existing = await createReferto({ squadra_di_casa: 'Esistente' })

    const first = validRecord('r-1', {
      goals: [{ nome_squadra: 'Juventus', squadra_casa: true, tempo: '1T', minuto: '10', rigore: true }],
    })
    const second = validRecord('r-2')
    delete second.created_at
    delete second.updated_at
    second.extra = 'x'
    const backup = serializeBackupCsv({
      version: '1.0.0',
      referti: [first, second] as unknown as Referto[],
    })

    const res = await fetch(`${baseUrl}/api/backup`, {
      method: 'POST',
      body: fileForm('backup', 'backup.csv', backup),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ restored: 2, previousSaved: true })

    const list = await listReferti()
    expect(list.map((r) => r.id)).toEqual(['r-1', 'r-2'])
    expect(list[0].goals).toEqual([
      { nome_squadra: 'Juventus', squadra_casa: true, tempo: '1T', minuto: '10', rigore: true },
    ])
    expect(list[1].created_at).toEqual(expect.any(String))
    expect('extra' in list[1]).toBe(false)

    const copyPath = join(dataDir, 'referti.pre-restore.json')
    expect(existsSync(copyPath)).toBe(true)
    const copy = JSON.parse(readFileSync(copyPath, 'utf8')) as { referti: Referto[] }
    expect(copy.referti.map((r) => r.id)).toEqual([existing.id])
  })

  it('POST /api/backup segnala previousSaved=false se non c\u2019erano dati', async () => {
    const backup = serializeBackupCsv({
      version: '1.0.0',
      referti: [validRecord('r-1')] as unknown as Referto[],
    })
    const res = await fetch(`${baseUrl}/api/backup`, {
      method: 'POST',
      body: fileForm('backup', 'backup.csv', backup),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ restored: 1, previousSaved: false })
    expect(existsSync(join(dataDir, 'referti.pre-restore.json'))).toBe(false)
  })

  it('POST /api/backup rifiuta backup non CSV o non validi senza toccare i dati', async () => {
    await createReferto()

    const jsonBackup = await fetch(`${baseUrl}/api/backup`, {
      method: 'POST',
      body: fileForm('backup', 'backup.json', JSON.stringify({ version: '1.0.0', referti: [] })),
    })
    expect(jsonBackup.status).toBe(400)
    expect(((await jsonBackup.json()) as { error: string }).error).toContain('backup CSV')

    const badRecord = validRecord('r-1')
    delete badRecord.gol_casa
    const invalid = await fetch(`${baseUrl}/api/backup`, {
      method: 'POST',
      body: fileForm(
        'backup',
        'backup.csv',
        serializeBackupCsv({ version: '1.0.0', referti: [badRecord] as unknown as Referto[] }),
      ),
    })
    expect(invalid.status).toBe(400)
    expect(((await invalid.json()) as { error: string }).error).toContain('gol_casa')

    const duplicate = await fetch(`${baseUrl}/api/backup`, {
      method: 'POST',
      body: fileForm(
        'backup',
        'backup.csv',
        serializeBackupCsv({
          version: '1.0.0',
          referti: [validRecord('r-1'), validRecord('r-1')] as unknown as Referto[],
        }),
      ),
    })
    expect(duplicate.status).toBe(400)
    expect(((await duplicate.json()) as { error: string }).error).toContain('duplicato')

    const missingFile = await fetch(`${baseUrl}/api/backup`, { method: 'POST', body: new FormData() })
    expect(missingFile.status).toBe(400)

    expect(await listReferti()).toHaveLength(1)
    expect(existsSync(join(dataDir, 'referti.pre-restore.json'))).toBe(false)
  })
})

describe('API scrape', () => {
  const scrapedA = {
    categoria: 'Prima categoria',
    squadra_di_casa: 'Juventus',
    squadra_ospite: 'Inter',
    data: '2025-09-21',
    gol_casa: 2,
    gol_ospite: 1,
  }
  const scrapedB = { ...scrapedA, data: '2025-09-28', squadra_ospite: 'Milan' }

  it('POST /api/scrape estrae i campi e gestisce gli errori', async () => {
    const ok = await fetch(`${baseUrl}/api/scrape`, {
      method: 'POST',
      body: fileForm('pdf', 'referto.pdf', JSON.stringify(scrapedA)),
    })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual(scrapedA)

    const noFile = await fetch(`${baseUrl}/api/scrape`, { method: 'POST', body: new FormData() })
    expect(noFile.status).toBe(400)
    expect(((await noFile.json()) as { error: string }).error).toContain('Nessun PDF')

    const bad = await fetch(`${baseUrl}/api/scrape`, {
      method: 'POST',
      body: fileForm('pdf', 'rotto.pdf', 'non è un pdf'),
    })
    expect(bad.status).toBe(500)
    expect(await bad.json()).toEqual({ error: 'Impossibile estrarre il PDF' })
  })

  it('POST /api/scrape/batch importa, riconosce duplicati e segnala i PDF illeggibili', async () => {
    const form = new FormData()
    form.append('pdfs', new Blob([JSON.stringify(scrapedA)]), 'a.pdf')
    form.append('pdfs', new Blob([JSON.stringify(scrapedA)]), 'a-copia.pdf')
    form.append('pdfs', new Blob(['non è un pdf']), 'rotto.pdf')
    const res = await fetch(`${baseUrl}/api/scrape/batch`, { method: 'POST', body: form })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      results: Array<{ filename: string; status: string; referto?: Referto; error?: string }>
    }
    expect(body.results.map((r) => [r.filename, r.status])).toEqual([
      ['a.pdf', 'created'],
      ['a-copia.pdf', 'duplicate'],
      ['rotto.pdf', 'failed'],
    ])
    expect(body.results[2].error).toBe('Impossibile estrarre il PDF')

    const list = await listReferti()
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      squadra_di_casa: 'Juventus',
      squadra_ospite: 'Inter',
      data: '2025-09-21',
      gol_casa: 2,
      gol_ospite: 1,
      rigori_casa: null,
      rigori_ospite: null,
      penalty_shootout: false,
      goals: [],
      sostituzioni: [],
      sanzioni: [],
    })

    const form2 = new FormData()
    form2.append('pdfs', new Blob([JSON.stringify(scrapedA)]), 'a.pdf')
    form2.append('pdfs', new Blob([JSON.stringify(scrapedB)]), 'b.pdf')
    const res2 = await fetch(`${baseUrl}/api/scrape/batch`, { method: 'POST', body: form2 })
    expect(res2.status).toBe(200)
    const body2 = (await res2.json()) as { results: Array<{ filename: string; status: string }> }
    expect(body2.results.map((r) => [r.filename, r.status])).toEqual([
      ['a.pdf', 'duplicate'],
      ['b.pdf', 'created'],
    ])
    expect(await listReferti()).toHaveLength(2)
  })

  it('POST /api/scrape/batch rifiuta una richiesta senza PDF', async () => {
    const res = await fetch(`${baseUrl}/api/scrape/batch`, { method: 'POST', body: new FormData() })
    expect(res.status).toBe(400)
    expect(((await res.json()) as { error: string }).error).toContain('Nessun PDF')
  })
})

describe('protezione dei dati', () => {
  it('con un file dati corrotto risponde 500 e non lo sovrascrive', async () => {
    const corrupt = '{ questo non è json'
    writeFileSync(getDataFile(), corrupt, 'utf8')

    const get = await fetch(`${baseUrl}/api/referti`)
    expect(get.status).toBe(500)
    const body = (await get.json()) as { error: string }
    expect(body.error).toContain('JSON non valido')
    expect(body.error).toContain('Nessun dato è stato modificato')

    const post = await postJson('/api/referti', validInput())
    expect(post.status).toBe(500)
    expect(((await post.json()) as { error: string }).error).toContain('JSON non valido')

    const del = await fetch(`${baseUrl}/api/referti/qualsiasi`, { method: 'DELETE' })
    expect(del.status).toBe(500)

    const backup = await fetch(`${baseUrl}/api/backup`)
    expect(backup.status).toBe(500)

    expect(readFileSync(getDataFile(), 'utf8')).toBe(corrupt)
  })

  it('con un file dati dalla struttura non valida risponde 500 con il dettaglio', async () => {
    const raw = JSON.stringify({ version: '1.0.0', referti: [{ id: 'x' }] })
    writeFileSync(getDataFile(), raw, 'utf8')

    const res = await fetch(`${baseUrl}/api/referti`)
    expect(res.status).toBe(500)
    const body = (await res.json()) as { error: string }
    expect(body.error).toContain('non ha una struttura valida')
    expect(body.error).toContain('referti[0]')
    expect(readFileSync(getDataFile(), 'utf8')).toBe(raw)
  })
})

describe('limiti di caricamento', () => {
  it('rifiuta un PDF oltre 5 MB con un messaggio dedicato', async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 1)
    const res = await fetch(`${baseUrl}/api/scrape`, { method: 'POST', body: fileForm('pdf', 'enorme.pdf', big) })
    expect(res.status).toBe(400)
    expect(((await res.json()) as { error: string }).error).toContain('5 MB')
  })

  it('rifiuta più di 20 PDF nel batch', async () => {
    const form = new FormData()
    const payload = JSON.stringify({ squadra_di_casa: 'A', squadra_ospite: 'B', data: '2025-09-21' })
    for (let i = 0; i < 21; i++) form.append('pdfs', new Blob([payload]), `f${i}.pdf`)
    const res = await fetch(`${baseUrl}/api/scrape/batch`, { method: 'POST', body: form })
    expect(res.status).toBe(400)
    expect(((await res.json()) as { error: string }).error).toContain('20 PDF')
  })
})
