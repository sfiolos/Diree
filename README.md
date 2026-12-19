# Diree

Diario personale per arbitri di calcio: tieni traccia dei referti delle partite dirette, con statistiche e importazione automatica da PDF.

Tutto resta **in locale**: i dati vivono in un file JSON sul tuo computer, nessun account, nessun server, nessuna dipendenza da servizi esterni. Cloni, avvii, usi.

---

## Funzionalità

- **Referto per partita**: inserimento a mano di tutto il necessario — categoria, risultato, gol, sostituzioni, sanzioni
- **Importazione PDF**: carica uno o più referti PDF generati da Sinfonia4you e la app pre-compila i campi; tu revisioni e confermi (i duplicati vengono riconosciuti)
- **Elenco e dettaglio**: lista filtrabile per categoria, squadra e intervallo di date, con vista dettaglio e modifica
- **Statistiche**: gol, cartellini e motivi di sanzione, calcolati sulle partite selezionate, con esportazione in PDF (elenco delle partite, numeri chiave e grafici)
- **Esporta**: dal menu «Esporta» della lista puoi scaricare la lista visualizzata (rispetta i filtri e l'ordinamento attivi) in **CSV**, in **PDF sintetico** (data, partita, risultato, categoria) o in **PDF completo** (tutti i referti con goal, sostituzioni e sanzioni)
- **Backup CSV**: dal menu «Backup» scarichi un backup completo in CSV di tutti i dati (partite, goal, sostituzioni, sanzioni) e lo ripristini quando vuoi (prima del ripristino viene salvata una copia dei dati correnti)

---

## Requisiti

- [Node.js](https://nodejs.org/) 20 o superiore (include `npm`)

Verifica con:

```bash
node -v   # deve restituire v20.x o superiore
```

---

## Installazione e avvio

```bash
git clone https://github.com/sfiolos/Diree.git
cd Diree
npm install
npm run dev
```

Poi apri **http://localhost:5173** nel browser.

`npm run dev` avvia due processi con un solo comando: il backend Node (porta 4000) e il frontend Vite (porta 5173, con proxy sulle API).

### Avvio con un doppio clic (Windows)

Dalla cartella del progetto, la prima volta esegui:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\crea-collegamento.ps1
```

Viene creato sul Desktop il collegamento **«Diree»** (icona blu con la D). Da lì in poi
basta un **doppio clic** sull'icona: `scripts\avvia.ps1` (lanciato in modo silenzioso da
`scripts\avvia.vbs`) ricompila il frontend solo se i sorgenti sono cambiati, salva una
copia di sicurezza dei dati in `data\backups\` (ultime 30, una per avvio), avvia il server
su **http://localhost:4000** e apre il browser. Se il server è già in esecuzione, si limita
ad aprire il browser. Per fermare il server chiudi la finestra minimizzata
«Diree server» nella barra delle applicazioni. Log di avvio in `data\avvio.log`.

### Modalità produzione (opzionale)

Per far girare tutto con un solo processo e una sola porta:

```bash
npm run build
npm start
```

L'app è disponibile su **http://localhost:4000**.

---

## I tuoi dati

- I referti vengono salvati in **`data/referti.json`**, accanto al progetto. Per usare un'altra cartella, imposta la variabile d'ambiente `DIREE_DATA_DIR`.
- La cartella `data/` è nel `.gitignore`: i tuoi dati **non finiranno mai nel repository**.
- Al primo avvio il file viene creato automaticamente — non serve configurare nulla.
- Ogni scrittura è **atomica** (file temporaneo + rinomina) e i dati vengono validati prima di essere salvati.
- Se il file dati è danneggiato o non valido, Diree mostra un errore e **non lo sovrascrive**: nessuna lista vuota silenziosa che cancellerebbe i dati al salvataggio successivo.
- **Backup**: dal tab «Le mie partite», apri il menu «Backup» e scegli «Scarica backup CSV» per scaricare una copia completa in CSV. «Ripristina backup CSV…» ricarica quel file (sovrascrive i dati attuali, con conferma) dopo aver salvato i dati precedenti in `data/referti.pre-restore.json`.
- Per spostarti su un altro computer, copia `data/referti.json` — è l'unico file che conta. Puoi anche copiarlo a mano invece di usare l'esportazione.

> ⚠️ Non essendoci cloud, il backup è la tua unica rete di sicurezza. Scarica periodicamente un backup CSV.

---

## Struttura del progetto

```
Diree/
├── src/                 Frontend React + TypeScript (Vite)
│   ├── components/      Form, lista, dettaglio, statistiche, import PDF
│   └── lib/             Statistiche, formattazione date, esportazioni CSV/PDF, backup CSV e relativi test
├── server/
│   ├── server.ts        Avvio del server (porta 4000)
│   ├── app.ts           API Express: referti, scrape, backup
│   ├── storage.ts       Lettura/scrittura atomica di data/referti.json
│   ├── validation.ts    Validazione di referti, input e backup
│   ├── scrape.ts        Estrazione dei campi dai PDF (pdf-parse)
│   └── *.test.ts        Test di API, storage, validazione e parser PDF
└── data/referti.json    I tuoi dati (creato al primo avvio, non nel repo)
```

### API

| Endpoint | Descrizione |
|---|---|
| `GET /api/referti` | Lista completa |
| `GET /api/referti/:id` | Un singolo referto |
| `POST /api/referti` | Crea |
| `PUT /api/referti/:id` | Modifica |
| `DELETE /api/referti/:id` | Elimina |
| `POST /api/scrape` | Estrae i campi da un PDF (non salva nulla) |
| `POST /api/scrape/batch` | Estrazione multipla con rilevamento duplicati |
| `GET /api/backup` | Scarica il backup CSV completo |
| `POST /api/backup` | Ripristina un backup CSV |

---

## Sviluppo

```bash
npm test        # test automatici (Vitest)
npm run lint    # controlli ESLint
npm run build   # type-check + build di produzione
```

Stack: React 19 · TypeScript · Vite · Express · pdf-parse · jsPDF · Bootstrap 5. Storage: un singolo file JSON, nessun database.

---

## Licenza

[MIT](LICENSE)
