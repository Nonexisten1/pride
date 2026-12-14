const { test } = require("node:test")
const assert = require("node:assert/strict")
const { readFileSync } = require("node:fs")
const { join } = require("node:path")
const { isXlsx } = require("../src/lib/chat-xlsx.ts")

test("XLSX validation distinguishes a workbook from other ZIP data", async () => {
  const workbook = readFileSync(join(__dirname, "fixtures/chat.xlsx"))
  const archive = readFileSync(join(__dirname, "fixtures/chat.zip"))
  assert.equal(await isXlsx(workbook), true)
  assert.equal(await isXlsx(archive), false)
  assert.equal(await isXlsx(readFileSync(join(__dirname, "fixtures/broken-workbook.xlsx"))), false)
  assert.equal(await isXlsx(workbook.subarray(0, -22)), false)
})

test('DOCX requires the Word manifest and document, not a ZIP or XLSX', async () => {
  const { isDocx } = require('../src/lib/chat-xlsx.ts')
  const file = name => readFileSync(join(__dirname, `fixtures/chat.${name}`))
  assert.equal(await isDocx(file('docx')), true)
  assert.equal(await isXlsx(file('docx')), false)
  assert.equal(await isDocx(file('xlsx')), false)
  assert.equal(await isDocx(file('zip')), false)
})
