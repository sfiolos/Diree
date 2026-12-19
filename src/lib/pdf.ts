import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { Referto } from '../types.ts'
import { formatDate } from './format.ts'
import {
  computeKeyNumbers,
  formatAverage,
  goalsPerMatchDistribution,
  matchResultDistribution,
  playerSanctionsByMicroReason,
  sanctionsByInterval,
  sanctionsPerMatchDistribution,
} from './stats.ts'

const MARGIN = 14
const PAGE_W = 210
const PAGE_H = 297
const CONTENT_W = PAGE_W - MARGIN * 2
const FOOTER_Y = PAGE_H - 8

type Rgb = [number, number, number]
const ACCENT: Rgb = [13, 110, 253]
const TRACK: Rgb = [242, 242, 247]
const LINE: Rgb = [226, 229, 236]
const TEXT: Rgb = [33, 37, 41]
const MUTED: Rgb = [110, 117, 125]

function setFill(doc: jsPDF, c: Rgb): void {
  doc.setFillColor(c[0], c[1], c[2])
}

function setText(doc: jsPDF, c: Rgb): void {
  doc.setTextColor(c[0], c[1], c[2])
}

function setDraw(doc: jsPDF, c: Rgb): void {
  doc.setDrawColor(c[0], c[1], c[2])
}

// I font standard di jsPDF usano la codifica WinAnsi: normalizziamo i caratteri
// tipografici più comuni (trattini, virgolette, puntini) in equivalenti ASCII.
function clean(text: string): string {
  return String(text ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function todayLabel(): string {
  const d = new Date()
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`
}

function pct(value: number): string {
  return `${value.toFixed(1)}%`
}

function plural(n: number, singular: string, pluralForm: string): string {
  return `${n} ${n === 1 ? singular : pluralForm}`
}

function cleanTitle(r: Referto): string {
  return `${r.squadra_di_casa || '—'} ${r.gol_casa} - ${r.gol_ospite} ${r.squadra_ospite || '—'}`
}

function scoreText(r: Referto): string {
  const base = `${r.gol_casa} - ${r.gol_ospite}`
  if (r.penalty_shootout) return `${base} (rig. ${r.rigori_casa ?? 0}-${r.rigori_ospite ?? 0})`
  return base
}

function categoryText(r: Referto): string {
  const parts = [r.categoria, r.girone ? `Girone ${r.girone}` : ''].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : '—'
}

function finalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
  return typeof last?.finalY === 'number' ? last.finalY : fallback
}

function drawTitle(doc: jsPDF, title: string, subtitle: string): number {
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  setText(doc, TEXT)
  doc.text(clean(title), MARGIN, 20)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  setText(doc, MUTED)
  doc.text(clean(subtitle), MARGIN, 26)
  return 34
}

function drawFooters(doc: jsPDF, label: string): void {
  const total = doc.getNumberOfPages()
  for (let i = 1; i <= total; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    setText(doc, MUTED)
    doc.text(clean(label), MARGIN, FOOTER_Y)
    doc.text(`Pagina ${i} di ${total}`, PAGE_W - MARGIN, FOOTER_Y, { align: 'right' })
  }
}

const baseTable = {
  theme: 'grid' as const,
  styles: {
    font: 'helvetica',
    fontSize: 8.2,
    cellPadding: 1.8,
    textColor: TEXT,
    lineColor: LINE,
    lineWidth: 0.1,
    overflow: 'linebreak' as const,
    valign: 'middle' as const,
  },
  headStyles: {
    fillColor: ACCENT,
    textColor: [255, 255, 255] as Rgb,
    fontStyle: 'bold' as const,
    fontSize: 8.2,
    lineColor: ACCENT,
    lineWidth: 0.1,
  },
  margin: { top: 16, bottom: 16, left: MARGIN, right: MARGIN },
}

function drawMatchesTable(doc: jsPDF, referti: Referto[], startY: number): number {
  const body = referti.map((r) => [
    clean(formatDate(r.data) || '—'),
    clean(`${r.squadra_di_casa || '—'} - ${r.squadra_ospite || '—'}`),
    clean(scoreText(r)),
    clean(categoryText(r)),
  ])
  autoTable(doc, {
    ...baseTable,
    startY,
    head: [['Data', 'Partita', 'Risultato', 'Categoria']],
    body,
    columnStyles: {
      0: { cellWidth: 23 },
      1: { cellWidth: 69 },
      2: { cellWidth: 35, halign: 'center' },
      3: { cellWidth: 'auto' },
    },
  })
  return finalY(doc, startY)
}

function ensureSpace(doc: jsPDF, y: number, needed: number): number {
  if (y + needed > PAGE_H - 18) {
    doc.addPage()
    return 20
  }
  return y
}

interface ColumnStyle {
  cellWidth?: number | 'auto'
  halign?: 'left' | 'center' | 'right'
}

function drawFullSection(
  doc: jsPDF,
  y: number,
  title: string,
  head: string[],
  rows: string[][],
  emptyText: string,
  columnStyles?: Record<string, ColumnStyle>,
): number {
  y = ensureSpace(doc, y, rows.length > 0 ? 24 : 10)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.4)
  setText(doc, TEXT)
  doc.text(clean(title), MARGIN, y + 3)
  const next = y + 5
  if (rows.length === 0) {
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(8)
    setText(doc, MUTED)
    doc.text(clean(emptyText), MARGIN, next + 3)
    return next + 7
  }
  autoTable(doc, {
    ...baseTable,
    startY: next,
    head: [head],
    body: rows,
    styles: { ...baseTable.styles, fontSize: 7.8, cellPadding: 1.5 },
    headStyles: { ...baseTable.headStyles, fontSize: 7.8 },
    columnStyles,
  })
  return finalY(doc, next) + 3
}

function drawFullReferto(doc: jsPDF, r: Referto, y: number): number {
  y = ensureSpace(doc, y, 30)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  setText(doc, TEXT)
  doc.text(clean(cleanTitle(r)), MARGIN, y + 3)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  setText(doc, MUTED)
  doc.text(clean(formatDate(r.data) || '—'), PAGE_W - MARGIN, y + 3, { align: 'right' })
  y += 7

  const metaParts = [categoryText(r), r.stagione ? `Stagione ${r.stagione}` : '', r.orario, r.localita].filter(
    (p) => p && p !== '—',
  )
  doc.setFontSize(8)
  setText(doc, MUTED)
  if (metaParts.length > 0) {
    const metaLines = doc.splitTextToSize(clean(metaParts.join(' · ')), CONTENT_W)
    doc.text(metaLines, MARGIN, y)
    y += metaLines.length * 3.6
  }

  const extra: string[] = []
  if (r.penalty_shootout) extra.push(`Rigori: ${r.rigori_casa ?? 0} - ${r.rigori_ospite ?? 0}`)
  if (r.recupero_1t) extra.push(`Recupero 1°T: ${r.recupero_1t}`)
  if (r.recupero_2t) extra.push(`Recupero 2°T: ${r.recupero_2t}`)
  if (extra.length > 0) {
    doc.text(clean(extra.join(' · ')), MARGIN, y)
    y += 3.8
  }
  y += 2

  y = drawFullSection(
    doc,
    y,
    'Goal',
    ['Squadra', 'Campo', 'Tempo', 'Minuto', 'Rigore'],
    r.goals.map((g) => [
      clean(g.nome_squadra || '—'),
      g.squadra_casa ? 'Casa' : 'Ospite',
      clean(g.tempo),
      clean(g.minuto),
      g.rigore ? 'Sì' : 'No',
    ]),
    'Nessun marcatore.',
    { 0: { cellWidth: 64 }, 1: { cellWidth: 24 }, 2: { cellWidth: 24 }, 3: { cellWidth: 24 }, 4: { cellWidth: 'auto' } },
  )

  y = drawFullSection(
    doc,
    y,
    'Sostituzioni',
    ['Squadra', 'Tempo', 'Minuto', 'Esce', 'Entra'],
    r.sostituzioni.map((s) => [
      clean(s.nome_squadra || '—'),
      clean(s.tempo),
      clean(s.minuto),
      clean(`${s.esce_numero ? `${s.esce_numero} ` : ''}${s.esce_nome}`.trim() || '—'),
      clean(`${s.entra_numero ? `${s.entra_numero} ` : ''}${s.entra_nome}`.trim() || '—'),
    ]),
    'Nessuna sostituzione.',
    { 0: { cellWidth: 52 }, 1: { cellWidth: 28 }, 2: { cellWidth: 16 }, 3: { cellWidth: 'auto' }, 4: { cellWidth: 'auto' } },
  )

  y = drawFullSection(
    doc,
    y,
    'Sanzioni',
    ['Tipo', 'Nome', 'Squadra', 'Tempo', 'Min.', 'Motivo'],
    r.sanzioni.map((s) => [
      s.ammonizione ? 'Ammonizione' : 'Espulsione',
      clean(`${s.numero ? `${s.numero} ` : ''}${s.nome_}`.trim() || '—'),
      clean(s.nome_squadra || '—'),
      clean(s.tempo),
      clean(s.minuto),
      clean(`${s.motivo_macro}${s.motivo_micro ? ` - ${s.motivo_micro}` : ''}`),
    ]),
    'Nessuna sanzione.',
    {
      0: { cellWidth: 22 },
      1: { cellWidth: 40 },
      2: { cellWidth: 38 },
      3: { cellWidth: 22 },
      4: { cellWidth: 12, halign: 'center' },
      5: { cellWidth: 'auto' },
    },
  )

  return y + 4
}

export function buildMatchesPdf(referti: Referto[], variant: 'minimal' | 'full'): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const generated = todayLabel()

  if (variant === 'minimal') {
    const y = drawTitle(
      doc,
      'Diree · Partite',
      `Elenco sintetico · ${plural(referti.length, 'partita', 'partite')} · generato il ${generated}`,
    )
    drawMatchesTable(doc, referti, y)
    drawFooters(doc, 'Diree · Elenco partite')
    return doc
  }

  let y = drawTitle(
    doc,
    'Diree · Referti completi',
    `${plural(referti.length, 'partita', 'partite')} · generato il ${generated}`,
  )
  for (const r of referti) y = drawFullReferto(doc, r, y)
  drawFooters(doc, 'Diree · Referti completi')
  return doc
}

// ---------------------------------------------------------------------------
// Statistiche
// ---------------------------------------------------------------------------

function chartHeading(doc: jsPDF, y: number, title: string, caption: string, needed = 76): number {
  if (y + needed > PAGE_H - 18) {
    doc.addPage()
    y = 20
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  setText(doc, TEXT)
  doc.text(clean(title), MARGIN, y + 4)
  y += 7
  if (caption) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.8)
    setText(doc, MUTED)
    const lines = doc.splitTextToSize(clean(caption), CONTENT_W) as string[]
    doc.text(lines, MARGIN, y + 2.6)
    y += lines.length * 3.4 + 2
  }
  return y + 4
}

interface ChartDatum {
  label: string
  value: number
  display: string
}

function drawVerticalBars(doc: jsPDF, data: ChartDatum[], top: number, height = 40): number {
  if (data.length === 0) {
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(8)
    setText(doc, MUTED)
    doc.text('Nessun dato disponibile.', MARGIN, top + 4)
    return top + 12
  }
  const n = data.length
  const max = Math.max(1e-9, ...data.map((d) => d.value))
  const dense = n > 12
  const gap = dense ? 1.2 : 4
  const colW = (CONTENT_W - gap * (n - 1)) / n
  const valueSize = dense ? 5 : 6.6
  const labelSize = dense ? 5.4 : 7
  data.forEach((d, i) => {
    const x = MARGIN + i * (colW + gap)
    setFill(doc, TRACK)
    doc.roundedRect(x, top, colW, height, 1.2, 1.2, 'F')
    const h = d.value > 0 ? Math.max(1.2, (d.value / max) * height) : 0
    if (h > 0) {
      setFill(doc, ACCENT)
      const radius = Math.min(1.2, h / 2)
      doc.roundedRect(x, top + height - h, colW, h, radius, radius, 'F')
    }
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(labelSize)
    setText(doc, MUTED)
    doc.text(clean(d.label), x + colW / 2, top + height + 3.8, { align: 'center' })
    doc.setFontSize(valueSize)
    setText(doc, TEXT)
    doc.text(clean(d.display), x + colW / 2, top + height + 7.4, { align: 'center' })
  })
  return top + height + 11
}

function drawHorizontalBars(doc: jsPDF, data: ChartDatum[], top: number): number {
  if (data.length === 0) {
    doc.setFont('helvetica', 'italic')
    doc.setFontSize(8)
    setText(doc, MUTED)
    doc.text('Nessun dato disponibile.', MARGIN, top + 4)
    return top + 12
  }
  const max = Math.max(1e-9, ...data.map((d) => d.value))
  const labelW = 68
  const valueW = 16
  const gap = 4
  const trackX = MARGIN + labelW + gap
  const trackW = CONTENT_W - labelW - valueW - gap * 2
  const rowH = 8.2
  const barH = 4.2
  let y = top
  for (const d of data) {
    if (y + rowH > PAGE_H - 18) {
      doc.addPage()
      y = 20
    }
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.4)
    setText(doc, TEXT)
    const lines = (doc.splitTextToSize(clean(d.label), labelW - 2) as string[]).slice(0, 2)
    const lineH = 3.1
    const textY = y + rowH / 2 - ((lines.length - 1) * lineH) / 2 + 1
    doc.text(lines, MARGIN, textY)

    const barY = y + rowH / 2 - barH / 2
    setFill(doc, TRACK)
    doc.roundedRect(trackX, barY, trackW, barH, 1.1, 1.1, 'F')
    const w = Math.max(1.1, (d.value / max) * trackW)
    setFill(doc, ACCENT)
    doc.roundedRect(trackX, barY, w, barH, 1.1, 1.1, 'F')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.4)
    setText(doc, TEXT)
    doc.text(clean(d.display), MARGIN + CONTENT_W, y + rowH / 2 + 1, { align: 'right' })
    y += rowH
  }
  return y
}

function drawKeyNumbers(doc: jsPDF, y: number, cards: Array<[string, string]>): number {
  const cols = 4
  const gap = 3
  const boxW = (CONTENT_W - gap * (cols - 1)) / cols
  const boxH = 17
  cards.forEach(([value, label], i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const x = MARGIN + col * (boxW + gap)
    const top = y + row * (boxH + gap)
    setDraw(doc, LINE)
    setFill(doc, [255, 255, 255])
    doc.setLineWidth(0.15)
    doc.roundedRect(x, top, boxW, boxH, 1.8, 1.8, 'FD')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    setText(doc, TEXT)
    doc.text(clean(value), x + boxW / 2, top + 7.5, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6.5)
    setText(doc, MUTED)
    const lines = (doc.splitTextToSize(clean(label), boxW - 3) as string[]).slice(0, 2)
    doc.text(lines, x + boxW / 2, top + 11.4, { align: 'center' })
  })
  const rows = Math.ceil(cards.length / cols)
  return y + rows * boxH + (rows - 1) * gap
}

function drawNote(doc: jsPDF, y: number, text: string): number {
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(7.4)
  setText(doc, MUTED)
  doc.text(clean(text), MARGIN, y + 3)
  return y + 7
}

export function buildStatsPdf(referti: Referto[]): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  let y = drawTitle(
    doc,
    'Diree · Statistiche',
    `${plural(referti.length, 'partita selezionata', 'partite selezionate')} · generato il ${todayLabel()}`,
  )

  // 1. Partite selezionate (elenco minimo)
  y = chartHeading(doc, y, 'Partite selezionate', 'Elenco minimo delle partite incluse nel calcolo.', 40)
  y = drawMatchesTable(doc, referti, y) + 9

  // 2. Numeri chiave
  const key = computeKeyNumbers(referti)
  const cards: Array<[string, string]> = [
    [String(key.matches), 'Numero di partite'],
    [String(key.totalGoals), 'Gol totali'],
    [formatAverage(key.avgGoals), 'Media gol / partita'],
    [String(key.playerYellows), 'Ammonizioni calciatori'],
    [formatAverage(key.avgPlayerYellows), 'Media ammonizioni calciatori'],
    [String(key.playerReds), 'Espulsioni calciatori'],
    [formatAverage(key.avgPlayerReds), 'Media espulsioni calciatori'],
    [String(key.otherYellows), 'Ammonizioni dirigenti'],
    [formatAverage(key.avgOtherYellows), 'Media ammonizioni dirigenti'],
    [String(key.otherReds), 'Espulsioni dirigenti'],
    [formatAverage(key.avgOtherReds), 'Media espulsioni dirigenti'],
  ]
  y = chartHeading(doc, y, 'Numeri chiave', '', 54)
  y = drawKeyNumbers(doc, y, cards) + 9

  // 3. Distribuzione esiti partita
  const results = matchResultDistribution(referti)
  y = chartHeading(
    doc,
    y,
    'Distribuzione esiti partita',
    'Percentuale di partite concluse con vittoria della squadra di casa, vittoria della squadra ospite o pareggio.',
  )
  y = drawVerticalBars(
    doc,
    results.map((r) => ({ label: r.label, value: r.percentage, display: pct(r.percentage) })),
    y,
    42,
  )

  // 4. Gol per partita
  const goals = goalsPerMatchDistribution(referti)
  y = chartHeading(doc, y, 'Gol per partita', 'Numero di partite in cui sono stati segnati 0, 1, 2, … goal complessivi.')
  y = drawVerticalBars(
    doc,
    goals.map((g) => ({ label: String(g.goals), value: g.matches, display: String(g.matches) })),
    y,
    42,
  )

  // 5. Sanzioni per partita
  const sanctions = sanctionsPerMatchDistribution(referti)
  y = chartHeading(
    doc,
    y,
    'Sanzioni per partita',
    'Numero di partite in base al totale di sanzioni comminate (ogni espulsione vale due ammonizioni).',
  )
  y = drawVerticalBars(
    doc,
    sanctions.map((s) => ({
      label: String(s.weightedSanctions),
      value: s.matches,
      display: String(s.matches),
    })),
    y,
    42,
  )
  y = drawNote(doc, y, 'Nota: ai fini della statistica, un cartellino rosso equivale a due cartellini gialli.') + 3

  // 6. Sanzioni per intervallo di 5 minuti
  const intervals = sanctionsByInterval(referti)
  y = chartHeading(
    doc,
    y,
    'Sanzioni per intervallo di 5 minuti',
    'Percentuale delle sanzioni comminate in ciascun intervallo di 5 minuti, su una linea temporale di 90 minuti.',
  )
  y = drawVerticalBars(
    doc,
    intervals.map((i) => ({ label: i.label, value: i.percentage, display: pct(i.percentage) })),
    y,
    42,
  )

  // 7. Ammonizioni calciatori per motivo
  const micro = playerSanctionsByMicroReason(referti)
  y = chartHeading(
    doc,
    y,
    'Ammonizioni calciatori per motivo',
    'Percentuale delle ammonizioni comminate ai calciatori, raggruppate per motivo.',
    40,
  )
  drawHorizontalBars(
    doc,
    micro.map((m) => ({ label: m.label, value: m.percentage, display: pct(m.percentage) })),
    y,
  )

  drawFooters(doc, 'Diree · Statistiche')
  return doc
}

export function downloadMatchesPdf(referti: Referto[], variant: 'minimal' | 'full'): void {
  const stamp = new Date().toISOString().slice(0, 10)
  const name = variant === 'minimal' ? 'sintetico' : 'completo'
  buildMatchesPdf(referti, variant).save(`diree-partite-${name}-${stamp}.pdf`)
}

export function downloadStatsPdf(referti: Referto[]): void {
  const stamp = new Date().toISOString().slice(0, 10)
  buildStatsPdf(referti).save(`diree-statistiche-${stamp}.pdf`)
}
