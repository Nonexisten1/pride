import assert from "node:assert/strict"
import { mock, test } from "bun:test"
import { Children } from "react"
import { renderToStaticMarkup } from "react-dom/server"

const portal = mock(async () => ({ all_orders: true, muted: ["paid"] }))
const session = mock(async () => "current")
class PortalError extends Error {
  constructor(status) { super(); this.status = status }
}
mock.module("../src/lib/portal", () => ({ portal, session, PortalError }))
mock.module("next/navigation", () => ({ redirect: path => { throw new Error(`redirect ${path}`) } }))
const { Notifications } = await import("../src/app/notifications")

test("personal settings whitelist events and recheck the session on save", async () => {
  const page = await Notifications({ staff: false, saved: "yes" })
  const html = renderToStaticMarkup(page)
  assert.match(html, /Настройки сохранены/)
  assert.match(html, /Все заказы компании/)
  const save = Children.toArray(page.props.children).find(child => child.type === "form").props.action
  const data = new FormData()
  data.set("scope", "all")
  data.set("paid", "on")
  data.set("owner_id", "wrong")
  await assert.rejects(save(data), /account\/notifications\?saved=yes/)
  assert.deepEqual(portal.mock.calls.at(-1), ["/portal/notifications", { token: "current", body: {
    all_orders: true, muted: ["chat", "order_chat", "submitted", "accepted", "rejected", "proposal", "confirmed", "shipped", "documents_sent"],
  } }])
  portal.mockRejectedValueOnce(new PortalError(503))
  await assert.rejects(save(data), /saved=no/)
  session.mockResolvedValueOnce(null)
  await assert.rejects(save(data), /redirect \/login/)
})

test("manager settings exclude buyer scope and redirect administrators", async () => {
  const page = await Notifications({ staff: true })
  assert.doesNotMatch(renderToStaticMarkup(page), /Все заказы компании/)
  portal.mockRejectedValueOnce(new PortalError(403))
  await assert.rejects(Notifications({ staff: true }), /redirect \/staff$/)
})

test('account and staff routes use distinct sessions and propagate save feedback', async () => {
  const { default: Account } = await import('../src/app/account/notifications/page')
  const { default: Staff } = await import('../src/app/staff/notifications/page')
  for (const [Page, staff, saved] of [[Account, false, 'yes'], [Staff, true, 'no']]) {
    const view = await Page({ searchParams: Promise.resolve({ saved }) })
    assert.equal(view.type, Notifications)
    assert.deepEqual(view.props, { staff, saved })
    const html = renderToStaticMarkup(await view.type(view.props))
    assert.match(html, staff ? /Не удалось сохранить/ : /Настройки сохранены/)
    assert.deepEqual(session.mock.calls.at(-1), [staff ? 'user' : 'customer'])
  }
})
