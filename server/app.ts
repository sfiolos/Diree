import express from 'express'
import multer from 'multer'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DataFileError, findReferto, readReferti, savePreRestoreCopy, writeReferti } from './storage.ts'
import { extractFromPdf } from './scrape.ts'
import type { ScrapedReferto } from './scrape.ts'
import { validateRefertoInput, validateRefertiFile } from './validation.ts'
import { parseBackupCsv, serializeBackupCsv } from '../src/lib/backupCsv.ts'
import type { Referto } from '../src/types.ts'

export const DEFAULT_DIST_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')

export interface CreateAppOptions {
  /** Cartella del frontend compilato; `null` per non servire file statici (utile nei test). */
  distDir?: string | null
  /** Estrattore PDF personalizzabile (utile nei test). */
  extractPdf?: (buffer: Buffer) => Promise<ScrapedReferto>
}

function now(): string {
  return new Date().toISOString()
}

function refertoFromScraped(scraped: ScrapedReferto): Referto {
  const timestamp = now()
  return {
    categoria: scraped.categoria ?? '',
    girone: scraped.girone ?? '',
    stagione: scraped.stagione ?? '',
    squadra_di_casa: scraped.squadra_di_casa ?? '',
    squadra_ospite: scraped.squadra_ospite ?? '',
    data: scraped.data ?? '',
    orario: scraped.orario ?? '',
    localita: scraped.localita ?? '',
    gol_casa: scraped.gol_casa ?? 0,
    gol_ospite: scraped.gol_ospite ?? 0,
    rigori_casa: scraped.rigori_casa ?? null,
    rigori_ospite: scraped.rigori_ospite ?? null,
    penalty_shootout: scraped.penalty_shootout ?? false,
    recupero_1t: scraped.recupero_1t ?? '',
    recupero_2t: scraped.recupero_2t ?? '',
    goals: scraped.goals ?? [],
    sostituzioni: scraped.sostituzioni ?? [],
    sanzioni: scraped.sanzioni ?? [],
    id: randomUUID(),
    created_at: timestamp,
    updated_at: timestamp,
  }
}

function isDuplicate(list: Referto[], referto: Referto): boolean {
  return list.some(
    (x) =>
      x.data === referto.data &&
      x.squadra_di_casa === referto.squadra_di_casa &&
      x.squadra_ospite === referto.squadra_ospite,
  )
}

interface BatchResultItem {
  filename: string
  status: 'created' | 'duplicate' | 'failed'
  referto?: Referto
  error?: string
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const app = express()
  const extractPdf = options.extractPdf ?? extractFromPdf
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } })

  app.use(express.json({ limit: '10mb' }))

  app.get('/api/referti', (_req, res) => {
    res.json(readReferti().referti)
  })

  app.get('/api/referti/:id', (req, res) => {
    const referto = findReferto(req.params.id)
    if (!referto) {
      res.status(404).json({ error: 'Referto non trovato' })
      return
    }
    res.json(referto)
  })

  app.post('/api/referti', (req, res) => {
    const parsed = validateRefertoInput(req.body)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    const timestamp = now()
    const referto: Referto = {
      ...parsed.value,
      id: randomUUID(),
      created_at: timestamp,
      updated_at: timestamp,
    }
    const file = readReferti()
    file.referti.push(referto)
    writeReferti(file)
    res.status(201).json(referto)
  })

  app.put('/api/referti/:id', (req, res) => {
    const parsed = validateRefertoInput(req.body)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    const file = readReferti()
    const idx = file.referti.findIndex((r) => r.id === req.params.id)
    if (idx === -1) {
      res.status(404).json({ error: 'Referto non trovato' })
      return
    }
    const existing = file.referti[idx]
    const updated: Referto = {
      ...parsed.value,
      id: existing.id,
      created_at: existing.created_at,
      updated_at: now(),
    }
    file.referti[idx] = updated
    writeReferti(file)
    res.json(updated)
  })

  app.delete('/api/referti/:id', (req, res) => {
    const file = readReferti()
    const next = file.referti.filter((r) => r.id !== req.params.id)
    if (next.length === file.referti.length) {
      res.status(404).json({ error: 'Referto non trovato' })
      return
    }
    file.referti = next
    writeReferti(file)
    res.status(204).send()
  })

  app.post('/api/scrape', upload.single('pdf'), async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Nessun PDF allegato' })
      return
    }
    try {
      const result = await extractPdf(req.file.buffer)
      res.json(result)
    } catch {
      res.status(500).json({ error: 'Impossibile estrarre il PDF' })
    }
  })

  app.post('/api/scrape/batch', upload.array('pdfs', 20), async (req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? []
    if (files.length === 0) {
      res.status(400).json({ error: 'Nessun PDF allegato' })
      return
    }

    const existingAtStart = readReferti().referti
    const created: Referto[] = []
    const results: BatchResultItem[] = []

    for (const f of files) {
      try {
        const referto = refertoFromScraped(await extractPdf(f.buffer))
        if (isDuplicate([...existingAtStart, ...created], referto)) {
          results.push({ filename: f.originalname, status: 'duplicate' })
        } else {
          created.push(referto)
          results.push({ filename: f.originalname, status: 'created', referto })
        }
      } catch {
        results.push({ filename: f.originalname, status: 'failed', error: 'Impossibile estrarre il PDF' })
      }
    }

    if (created.length > 0) {
      // Ricarica il file prima di scrivere: durante l'estrazione dei PDF possono
      // essere arrivate altre modifiche (es. una modifica manuale da un'altra scheda).
      const file = readReferti()
      let pushed = 0
      for (const referto of created) {
        const idx = results.findIndex((r) => r.status === 'created' && r.referto === referto)
        if (isDuplicate(file.referti, referto)) {
          if (idx >= 0) results[idx] = { filename: results[idx].filename, status: 'duplicate' }
          continue
        }
        file.referti.push(referto)
        pushed += 1
      }
      if (pushed > 0) writeReferti(file)
    }

    res.json({ results })
  })

  app.post('/api/backup', upload.single('backup'), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Nessun file di backup allegato' })
      return
    }
    const parsed = parseBackupCsv(req.file.buffer.toString('utf8'))
    if (!parsed.ok) {
      res.status(400).json({ error: `Il file di backup non è valido: ${parsed.error}` })
      return
    }
    const result = validateRefertiFile(parsed.value)
    if (!result.ok) {
      res.status(400).json({ error: `Il file di backup non è valido: ${result.error}` })
      return
    }
    const previousSaved = savePreRestoreCopy() !== null
    writeReferti(result.value)
    res.json({ restored: result.value.referti.length, previousSaved })
  })

  app.get('/api/backup', (_req, res) => {
    const file = readReferti()
    const date = new Date().toISOString().slice(0, 10)
    res.setHeader('Content-Disposition', `attachment; filename="diree-backup-${date}.csv"`)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.send(serializeBackupCsv(file))
  })

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint non trovato' })
  })

  // Serve the built frontend (dist/) when present, so `npm run build && npm start`
  // runs the whole app as a single local process.
  const distDir = options.distDir === undefined ? DEFAULT_DIST_DIR : options.distDir
  if (distDir && existsSync(distDir)) {
    app.use(express.static(distDir))
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(join(distDir, 'index.html'))
    })
  }

  // JSON error responses (multer errors, malformed bodies, storage errors, …) instead of HTML stack traces.
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err)
      return
    }
    if (err instanceof DataFileError) {
      res.status(500).json({ error: err.message })
      return
    }
    if (err instanceof Error && err.name === 'MulterError') {
      const code = (err as Error & { code?: string }).code
      const message =
        code === 'LIMIT_FILE_SIZE'
          ? 'File troppo grande (massimo 5 MB)'
          : code === 'LIMIT_UNEXPECTED_FILE'
            ? 'File o campo non valido (per l’import batch: massimo 20 PDF per volta)'
            : 'Caricamento del file non valido'
      res.status(400).json({ error: message })
      return
    }
    const status = typeof err === 'object' && err !== null && 'statusCode' in err ? Number(err.statusCode) : 0
    if (status === 413) {
      res.status(413).json({ error: 'Richiesta troppo grande' })
      return
    }
    const isClientError = status === 400 || err instanceof SyntaxError
    if (!isClientError) console.error(err)
    res.status(isClientError ? 400 : 500).json({
      error: isClientError ? 'Richiesta non valida' : 'Errore interno del server',
    })
  })

  return app
}
