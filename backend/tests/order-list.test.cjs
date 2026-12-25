require('ts-node/register/transpile-only')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { ContainerRegistrationKeys } = require('@medusajs/framework/utils')
const { listOrders } = require('../src/lib/order-requests')

function fixture(rows) {
  const calls = []
  const photos = []
  const admission = {
    listCompanyMembers: async () => [{company_id: 'our'}],
    listCompanies: async () => [{id: 'our'}],
    listAndCountOrderRequests: async (filter, options) => {
      calls.push({filter, options})
      return [rows, rows.length]
    },
  }
  const query = {graph: async ({filters}) => {
    photos.push(filters.id)
    return {data: [{id:'a', product:{status:'published', thumbnail:'https://example.org/a.jpg'}}]}
  }}
  const scope = { resolve: key => ({admission, [ContainerRegistrationKeys.QUERY]:query})[key] }
  return {calls, photos, list: query => listOrders({scope, query, auth_context:{actor_type:'customer', actor_id:'me'}},false)}
}

test('active orders scope before paging and load one batch of photos including accepted additions', async () => {
  const a = {variant_id:'a', quantity:4}
  const row = {status:'shipped', items:{lines:[a]}, total_kopecks:500, received_at:null}
  const {calls, photos, list} = fixture([{...row, order_number:8, proposal:{status:'accepted',total_kopecks:300,
    items:[{...a,quantity:1},{variant_id:'b',quantity:7}]}}, {...row, order_number:7}])
  const {orders} = await list({view:'active',offset:'30'})
  assert.deepEqual(calls[0].filter, {company_id:'our',received_at:null})
  assert.equal(calls[0].options.skip,30)
  assert.deepEqual(photos,[['a','b']])
  assert.equal(orders[0].order_number,8)
  assert.equal(orders[0].status_label,'Отправлен')
  assert.deepEqual(orders[0].effective_items.map(i=>[i.quantity,i.thumbnail]),[[5,'https://example.org/a.jpg'],[7,null]])
  assert.equal(orders[0].effective_total_kopecks,800)
  assert.equal(orders[0].items[0].quantity,4)
})

test('archive selects only confirmed receipts; old clients retain the complete history', async () => {
  const {calls, photos, list} = fixture([])
  await list({view:'archive'})
  await list({})
  assert.deepEqual(calls.map(c=>c.filter),[{company_id:'our',received_at:{$ne:null}},{company_id:'our'}])
  assert.deepEqual(photos,[])
  await assert.rejects(list({view:'other'}))
})

test('migration assigns unique numbers without assuming receipt for old orders', async () => {
  const { Migration20261225120000 } = require('../src/modules/admission/migrations/Migration20261225120000')
  const statements = []
  await Migration20261225120000.prototype.up.call({ addSql: sql => statements.push(sql) })
  const sql = statements.join(';')
  assert.match(sql, /alter table portal_order_request\s+add column order_number serial not null unique/i)
  assert.match(sql, /add column received_at timestamptz\s*$/i)
  assert.doesNotMatch(sql, /update portal_order_request/i)
})
