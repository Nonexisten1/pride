require('ts-node/register/transpile-only')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { ContainerRegistrationKeys, Modules } = require('@medusajs/framework/utils')
const { POST: submit } = require('../src/api/portal/applications/route.ts')
const { POST: suggest } = require('../src/api/portal/company-suggestion/route.ts')
const { GET: list } = require('../src/api/admin/portal/applications/route.ts')
const { GET: lookup } = require('../src/api/admin/portal/applications/lookup/route.ts')
const { GET: detail } = require('../src/api/admin/portal/applications/[id]/route.ts')
const { POST: action } = require('../src/api/admin/portal/applications/[id]/[action]/route.ts')
const { Migration20261209200000: Migration } = require('../src/modules/admission/migrations/Migration20261209200000.ts')
const backfill = require('../src/scripts/company-inn.ts').default

const inn = '7707083893'
const otherInn = '500100732259'
const date = new Date(Date.now() + 86400000)
while ([0, 6].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate() + 1)
const day = date.toISOString().slice(0, 10)
const original = {
  email: 'buyer@example.test', inn, full_name: 'Applicant', phone: '+70000000000', position: 'Buyer',
  company_name: 'Submitted company', company_location: 'Submitted city', callback_timezone: 'Europe/Moscow',
  callback_from: `${day}T10:00:00+03:00`, callback_until: `${day}T11:00:00+03:00`,
}
const review = {
  status: 'approved', inn, full_name: 'Reviewed buyer', phone: original.phone, position: original.position,
  company_location: 'Reviewed city', checked_details: true, checked_company: true,
  company: { mode: 'new', name: 'Verified company', location: 'Verified city' },
}

function fixture() {
  const state = { portal_application: [], portal_company: [], portal_admission_rate: [] }
  const options = { limited: false, registered: false, staff: true }
  const members = []
  function db(table) {
    const rows = state[table]
    let filters = {}, inserted, counting = false, offset = 0, limit = Infinity, projection, allowInn
    const subset = () => rows.filter(row => Object.entries(filters).every(([key, value]) => (row[key] ?? null) === value) && (!allowInn || !row.inn || row.inn === allowInn))
    const selected = row => projection ? Object.fromEntries(projection.map(key => [key, row[key]])) : row
    const result = () => {
      if (inserted) {
        const duplicate = table === 'portal_company' ? rows.some(row => row.inn === inserted.inn) :
          rows.some(row => row.email === inserted.email && row.status !== 'rejected')
        if (duplicate) return []
        rows.push({ status: 'pending', ...inserted })
        return [{ id: inserted.id }]
      }
      if (counting) return [{ count: String(subset().length) }]
      return subset().slice(offset, offset + limit).map(selected)
    }
    const query = {
      where: value => { if (typeof value === 'object') Object.assign(filters, value); return query },
      andWhere: callback => { callback({ whereNull: () => ({ orWhere: value => { allowInn = value.inn } }) }); return query },
      delete: async () => 0,
      clone: () => db(table).where(filters), select: (...keys) => { projection = keys; return query },
      orderBy: () => query, limit: n => { limit = n; return query }, offset: n => { offset = n; return query },
      count: () => { counting = true; return query }, first: async () => result()[0], forUpdate: () => query, forShare: () => query,
      insert: row => { inserted = row; return query }, onConflict: () => query, ignore: () => query, returning: () => query,
      update: async fields => subset().map(row => Object.assign(row, fields)).length,
      then: resolve => resolve(result()),
    }
    return query
  }
  db.raw = async () => ({ rows: options.limited ? [] : [{}] })
  db.fn = { now: () => new Date() }
  db.transaction = task => task(db)
  const service = {
    listStaffMembers: async () => options.staff ? [{ user_id: 'usr_manager' }] : [],
    retrieveCompany: async id => state.portal_company.find(row => row.id === id),
    listCompanyMembers: async ({ company_id, email }) => members.filter(row => row.company_id === company_id && row.email === email),
    createCompanyMembers: async row => members.push(row),
  }
  const scope = { resolve: key => ({
    [ContainerRegistrationKeys.PG_CONNECTION]: db,
    [Modules.AUTH]: { listProviderIdentities: async () => options.registered ? [{}] : [] },
    [Modules.LOCKING]: { execute: async (_key, task) => task() }, admission: service,
  })[key] }
  const call = async (handler, { body = {}, query = {}, params = {} } = {}) => {
    const response = { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this },
      json(data) { this.body = data }, sendStatus(code) { this.status(code) } }
    await handler({ scope, body, query, params, ip: '127.0.0.1', auth_context: { actor_id: 'usr_manager', actor_type: 'user' } }, response)
    return { status: response.statusCode, data: response.body }
  }
  return { call, scope, state, options, members }
}

test('public routes validate INN and callback, leave suggestions optional and reject registered or limited submissions', async t => {
  const { call, options, state } = fixture()
  const old = process.env.DADATA_API_KEY
  t.after(() => old === undefined ? delete process.env.DADATA_API_KEY : process.env.DADATA_API_KEY = old)
  delete process.env.DADATA_API_KEY
  assert.deepEqual((await call(suggest, { body: { inn: otherInn } })).data, { name: null })
  await assert.rejects(call(suggest, { body: { inn: '0000000000' } }), /Invalid request/)
  process.env.DADATA_API_KEY = 'test-only'
  options.limited = true
  assert.deepEqual((await call(suggest, { body: { inn } })).data, { name: null })
  assert.equal((await call(submit, { body: original })).status, 429)
  options.limited = false
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ suggestions: [
    { value: 'Directory name', data: { inn, type: 'LEGAL', branch_type: 'MAIN' } },
  ] }) }))
  assert.deepEqual((await call(suggest, { body: { inn } })).data, { name: 'Directory name' })
  await assert.rejects(call(submit, { body: { ...original, callback_from: 'not a date' } }), /future callback/)
  options.registered = true
  assert.deepEqual(await call(submit, { body: original }), { status: 409, data: { code: 'EMAIL_REGISTERED' } })
  options.registered = false
  assert.equal((await call(submit, { body: original })).status, 202)
  assert.equal((await call(submit, { body: { ...original, company_name: 'Not an overwrite' } })).status, 202)
  assert.equal(state.portal_application.length, 1)
  assert.equal(state.portal_application[0].company_name, original.company_name)
})

test('staff can reject, create or select a verified company and issue only an invitation bound to the application email', async () => {
  const { call, state, options, members } = fixture()
  const add = async email => {
    await call(submit, { body: { ...original, email } })
    return state.portal_application.at(-1).id
  }
  const execute = (id, name, body) => call(action, { params: { id, action: name }, body })
  const read = id => call(detail, { params: { id } })
  const search = inn => call(lookup, { query: { inn } })
  const rejectedId = await add(original.email)
  options.staff = false
  await assert.rejects(call(list), /Access denied/)
  options.staff = true
  await assert.rejects(read('pca_missing'), /not found/)
  await assert.rejects(execute('pca_missing', 'decision', review), /not found/)
  await assert.rejects(execute('pca_missing', 'invite'), /not found/)
  assert.equal((await execute(rejectedId, 'unknown')).status, 404)
  await assert.rejects(execute(rejectedId, 'invite'), /must be approved/)
  assert.deepEqual((await execute(rejectedId, 'decision', { status: 'rejected' })).data, { status: 'rejected' })
  const id = await add(original.email)
  assert.notEqual(id, rejectedId)
  assert.equal((await call(list, { query: { email: original.email, limit: '1' } })).data.count, 2)
  assert.equal((await read(id)).data.company, null)
  assert.equal((await search(inn)).data.company, null)
  await assert.rejects(execute(id, 'decision', { ...review, checked_details: false }), /Invalid request/)
  const companyId = (await execute(id, 'decision', review)).data.company_id
  await assert.rejects(execute(id, 'decision', review), /already reviewed/)
  assert.equal((await search(inn)).data.company.id, companyId)
  assert.equal((await read(id)).data.company.company_name, review.company.name)
  const secondId = await add('other@example.test')
  await assert.rejects(execute(secondId, 'decision', review), /already exists/)
  const existing = { ...review, company: { mode: 'existing', id: companyId } }
  await assert.rejects(execute(secondId, 'decision', { ...existing, inn: otherInn }), /does not match/)
  assert.equal((await execute(secondId, 'decision', existing)).data.company_id, companyId)
  await assert.rejects(execute(secondId, 'invite', { email: 'swap@example.test' }), /Invalid request/)
  assert.equal((await execute(secondId, 'invite')).data.email, 'other@example.test')
  assert.equal(members[0].company_id, companyId)
  assert.equal(state.portal_company[0].company_location, 'Verified city')
})

test('migration preserves cabinet identity and backfill cannot overwrite a verified INN', async t => {
  const statements = []
  await Migration.prototype.up.call({ addSql: sql => statements.push(sql) })
  assert.match(statements.join('\n'), /case when status = 'approved' then id end/)
  assert.match(statements.join('\n'), /create unique index portal_application_open_email[\s\S]*where status in \('pending', 'approved'\)/)
  assert.doesNotMatch(statements.join('\n'), /delete from portal_company/i)
  const { scope, state } = fixture()
  state.portal_company.push({ id: 'pco_legacy', status: 'approved' })
  const originalEnv = { COMPANY_ID: process.env.COMPANY_ID, COMPANY_INN: process.env.COMPANY_INN }
  t.after(() => { for (const [key, value] of Object.entries(originalEnv)) if (value === undefined) delete process.env[key]; else process.env[key] = value })
  process.env.COMPANY_ID = 'pco_legacy'
  process.env.COMPANY_INN = 'bad'
  await assert.rejects(backfill({ container: scope }), /valid COMPANY_INN/)
  process.env.COMPANY_INN = inn
  await backfill({ container: scope })
  assert.equal(state.portal_company[0].inn, inn)
  process.env.COMPANY_INN = otherInn
  await assert.rejects(backfill({ container: scope }), /already assigned/)
})
