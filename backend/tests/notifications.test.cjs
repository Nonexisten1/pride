require('ts-node/register/transpile-only')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const buyer = require('../src/api/portal/notifications/route.ts')
const manager = require('../src/api/admin/portal/notifications/route.ts')
const { Migration20261212160000 } = require('../src/modules/admission/migrations/Migration20261212160000.ts')

function client(role, id, settings = new Map()) {
  const staff = role !== 'customer'
  const routes = staff ? manager : buyer
  const service = {
    listCompanyMembers: async () => [{ id, company_id: 'company' }],
    listCompanies: async () => [{ id: 'company' }],
    listStaffMembers: async () => [{ id, role, user_id: id }],
  }
  const db = () => ({
    where: ({ owner_id }) => ({ first: async () => settings.get(owner_id) }),
    insert: data => ({ onConflict: () => ({ merge: async () => settings.set(data.owner_id, data) }) }),
  })
  return async body => {
    let result
    const req = { auth_context: { actor_type: staff ? 'user' : 'customer', actor_id: id }, body,
      scope: { resolve: key => key === 'admission' ? service : db } }
    await routes[body ? 'POST' : 'GET'](req, { json: data => { result = data } })
    return result
  }
}

test('only the owner can change scope, mandatory and foreign fields are rejected', async () => {
  const settings = new Map()
  const first = client('customer', 'first', settings)
  const second = client('customer', 'second', settings)
  assert.deepEqual(await first(), { all_orders: false, muted: [] })
  const choice = { all_orders: true, muted: ['paid'] }
  await first(choice)
  assert.deepEqual(await first(), choice)
  assert.deepEqual(await second(), { all_orders: false, muted: [] })
  for (const extra of [{ owner_id: 'second' }, { muted: ['password'] }, { muted: ['application'] }]) {
    await assert.rejects(first({ ...choice, ...extra }), /Invalid request/)
  }
})

test('only managers can opt out of new applications and proposal replies', async () => {
  const staff = client('manager', 'staff')
  const choice = { all_orders: false, muted: ['application', 'accepted'] }
  await staff(choice)
  assert.deepEqual(await staff(), choice)
  await assert.rejects(staff({ ...choice, all_orders: true }), /Invalid request/)
  await assert.rejects(client('administrator', 'admin')(), /Access denied/)
})

test('migration keeps pre-existing orders without an author and does not subscribe chat inserts', async () => {
  const sql = []
  await Migration20261212160000.prototype.up.call({ addSql: text => sql.push(text) })
  assert.match(sql.join('\n'), /add column author_id text;/)
  assert.doesNotMatch(sql.join('\n'), /on portal_chat_message/)
})
