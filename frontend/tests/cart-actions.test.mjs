import assert from "node:assert/strict"
import { mock, test } from "bun:test"
import { orderDraftKey } from "../src/lib/order-draft-key"

class PortalError extends Error { constructor(status) { super(); this.status = status } }
const portal = mock()
const session = mock()
mock.module("../src/lib/portal", () => ({ portal, session, PortalError }))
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
