import assert from "node:assert/strict"
import { mock, test } from "bun:test"
import { orderDraftKey } from "../src/lib/order-draft-key"

class PortalError extends Error { constructor(status) { super(); this.status = status } }
const portal = mock()
const session = mock()
mock.module("../src/lib/portal", () => ({ portal, session, PortalError }))
const route = path => { throw new Error(path) }
mock.module("next/navigation", () => ({ redirect: route, notFound: () => route("not-found") }))
const { decideProposal } = await import("../src/app/order-actions")
const { cartAction } = await import("../src/app/cart/actions")
const key = orderDraftKey("member")

function account() {
  portal.mockReset()
  session.mockResolvedValue("signed-in")
  portal.mockResolvedValueOnce({ member_id: "member" })
}

test("cart actions use the current buyer and return the latest cart on a conflict", async () => {
  account()
  const command = { action: "edit", revision: "first", items: [] }
  portal.mockResolvedValueOnce({ conflict: true, cart: { revision: "latest", items: [] } })
  const result = await cartAction(key, command)
  assert.equal(result.cart.revision, "latest")
  assert.match(result.error, /Корзина изменилась/)
  assert.deepEqual(portal.mock.calls[1], ["/portal/cart", { token: "signed-in", body: command }])
  account()
  assert.match((await cartAction(orderDraftKey("other"), command)).error, /другой аккаунт/)
  assert.equal(portal.mock.calls.length, 1)
})

test("cart actions report session, validation and service failures", async () => {
  session.mockResolvedValue(undefined)
  assert.match((await cartAction(key)).error, /Войдите/)
  for (const [failure, expected] of [[new PortalError(403), /Войдите/], [new PortalError(400), /Минимальная сумма/], [new Error(), /Попробуйте/]]) {
    account()
    portal.mockRejectedValueOnce(failure)
    assert.match((await cartAction(key)).error, expected)
  }
  account()
  const cart = { revision: "fresh", items: [] }
  portal.mockResolvedValueOnce({ cart })
  assert.deepEqual(await cartAction(key), { cart })
})


test("the proposal action keeps a buyer on the existing order workflow", async () => {
  const form = new FormData()
  await assert.rejects(decideProposal("invalid", {}, form), /not-found/)
  session.mockResolvedValue(undefined)
  await assert.rejects(decideProposal("por_example", {}, form), /login/)
  session.mockResolvedValue("signed-in")
  assert.match((await decideProposal("por_example", {}, form)).error, /Выберите решение/)
  form.set("decision", "accept")
  portal.mockReset()
  portal.mockRejectedValueOnce(new PortalError(409))
  assert.match((await decideProposal("por_example", {}, form)).error, /уже изменилось/)
  portal.mockResolvedValueOnce({})
  await assert.rejects(decideProposal("por_example", {}, form), /orders\/por_example/)
  assert.deepEqual(portal.mock.calls[1], ["/portal/orders/por_example/proposal", { token: "signed-in", body: { decision: "accept" } }])
})
