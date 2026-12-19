import { useState } from 'react'
import type { Referto } from '../types.ts'
import Modal from './Modal.tsx'
import Stats from './Stats.tsx'

interface StatsModalProps {
  referti: Referto[]
  show: boolean
  onClose: () => void
}

function StatsModal({ referti, show, onClose }: StatsModalProps) {
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')

  const handleExport = async () => {
    setExporting(true)
    setError('')
    try {
      // Caricamento su richiesta: jsPDF non entra nel bundle iniziale.
      const { downloadStatsPdf } = await import('../lib/pdf.ts')
      downloadStatsPdf(referti)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore durante l'esportazione.")
    } finally {
      setExporting(false)
    }
  }

  const handleClose = () => {
    setError('')
    onClose()
  }

  return (
    <Modal
      show={show}
      title="Statistiche"
      size="xl"
      onClose={handleClose}
      actions={
        referti.length > 0 ? (
          <>
            {error && <span className="small text-danger me-2">{error}</span>}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={exporting}
              onClick={() => void handleExport()}
            >
              {exporting ? 'Esportazione…' : 'Esporta PDF'}
            </button>
          </>
        ) : undefined
      }
    >
      {referti.length === 0 ? (
        <p className="text-muted mb-0">Seleziona almeno una partita per visualizzare le statistiche.</p>
      ) : (
        <Stats referti={referti} />
      )}
    </Modal>
  )
}

export default StatsModal
