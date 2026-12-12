import { liveServer } from './src/live.mjs'

liveServer({ origin: process.env.PORTAL_ORIGIN || 'http://127.0.0.1:3000',
  medusa: process.env.MEDUSA_URL || 'http://127.0.0.1:9000' }).listen(3101, '127.0.0.1')
