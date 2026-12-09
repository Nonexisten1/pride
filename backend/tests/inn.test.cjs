const { test } = require('node:test')
const assert = require('node:assert/strict')
const { validInn, companySuggestion } = require('../src/lib/inn.cjs')

test('validates organization and entrepreneur INNs including every checksum', () => {
  for (const value of ['7707083893', '500100732259']) assert.equal(validInn(value), true)
  for (const value of ['7707083894', '500100732249', '500100732250', '0000000000', '770708389', '770708389x']) {
    assert.equal(validInn(value), false)
  }
})

test('requests only the INN and selects the exact headquarters or entrepreneur name', async () => {
  for (const [inn, type, name] of [['7707083893', 'LEGAL', 'ООО Тест'], ['500100732259', 'INDIVIDUAL', 'ИП Тест']]) {
    const result = await companySuggestion(inn, 'test-key', async (url, init) => {
      assert.match(url, /\/findById\/party$/)
      assert.equal(init.headers.Authorization, 'Token test-key')
      assert.deepEqual(JSON.parse(init.body), type === 'LEGAL' ? { query: inn, type, branch_type: 'MAIN' } : { query: inn, type })
      return { ok: true, json: async () => ({ suggestions: [
        { value: 'Not a match', data: { inn: 'other', type } },
        { value: name, data: { inn, type, branch_type: type === 'LEGAL' ? 'MAIN' : null } },
      ] }) }
    })
    assert.equal(result, name)
  }
})

test('missing config, no match, timeout and quota failures leave the suggestion empty', async () => {
  const inn = '7707083893'
  assert.equal(await companySuggestion(inn, undefined, () => assert.fail('Unexpected request')), null)
  assert.equal(await companySuggestion(inn, 'key', async () => ({ ok: false, status: 429 })), null)
  assert.equal(await companySuggestion(inn, 'key', async () => { throw new Error('timeout') }), null)
  assert.equal(await companySuggestion(inn, 'key', async () => ({ ok: true, json: async () => ({ suggestions: [] }) })), null)
})
