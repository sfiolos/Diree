import { existsSync } from 'node:fs'
import { createApp, DEFAULT_DIST_DIR } from './app.ts'

const PORT = Number(process.env.PORT ?? 4000)
const app = createApp()

app.listen(PORT, () => {
  console.log(`Backend in ascolto su http://localhost:${PORT}`)
  if (existsSync(DEFAULT_DIST_DIR)) {
    console.log(`Frontend servito da ${DEFAULT_DIST_DIR}`)
  } else {
    console.log('Cartella dist/ assente: esegui «npm run build» per servire anche il frontend.')
  }
})
