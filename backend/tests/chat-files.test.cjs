require('ts-node/register/transpile-only')
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { randomUUID } = require('node:crypto')
const { readFileSync } = require('node:fs')
const { readAttachment } = require('../src/lib/company-chat.ts')
const request_id = randomUUID()
const doc = { filename:'test.docx', content_base64:readFileSync(__dirname + '/fixtures/chat.docx','base64') }
const pdf = size => ({ filename:'file.pdf', content_base64:Buffer.from('%PDF-1.7\n'+'a'.repeat(size-14)+'%%EOF').toString('base64') })

test('chat accepts old one-file requests and five documents, rejects mixed and excessive uploads', async () => {
  assert.equal((await readAttachment({request_id,...doc})).files.length,1)
  const files = Array(5).fill(doc)
  assert.equal((await readAttachment({request_id,files})).files.length,5)
  for (const invalid of [{...doc,files},{files:[]},{files:[...files,doc]},{files:[{...doc,filename:'test.xlsx'}]}]) {
    await assert.rejects(readAttachment({request_id,...invalid}))
  }
})

test('chat accepts exactly ten MiB but refuses one additional byte', async () => {
  const max = 10*1024*1024
  assert.equal((await readAttachment({request_id,...pdf(max)})).files[0].bytes.length,max)
  await assert.rejects(readAttachment({request_id,...pdf(max+1)}))
})
