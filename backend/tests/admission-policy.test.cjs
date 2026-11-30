const { test } = require("node:test")
const assert = require("node:assert/strict")
const { validateCallback, tokenHash, callbackHours, validateInvitation } = require("../src/modules/admission/policy.cjs")
const now = Date.parse("2030-01-01T00:00:00Z")
const valid = () => ({ callback_from: "2030-01-07T12:00:00+07:00", callback_until: "2030-01-07T13:00:00+07:00", callback_timezone: "Asia/Novosibirsk" })

test("callback is converted from client timezone into Moscow business hours", () => {
  const result = validateCallback(valid(), now)
  assert.equal(result.callback_from.toISOString(), "2030-01-07T05:00:00.000Z")
  assert.equal(result.callback_until.toISOString(), "2030-01-07T06:00:00.000Z")
  assert.deepEqual(callbackHours(), { timezone: "Europe/Moscow", weekdays: [1, 2, 3, 4, 5], opens: "08:00", closes: "17:00" })
})
test("callback rejects weekends, past times, reversed and out-of-hours intervals", () => {
  for (const [from, until] of [
    ["2030-01-06T08:00:00+03:00", "2030-01-06T09:00:00+03:00"],
    ["2029-12-31T08:00:00+03:00", "2029-12-31T09:00:00+03:00"],
    ["2030-01-07T07:59:00+03:00", "2030-01-07T09:00:00+03:00"],
    ["2030-01-07T16:00:00+03:00", "2030-01-07T17:01:00+03:00"],
    ["2030-01-07T10:00:00+03:00", "2030-01-07T09:00:00+03:00"],
    ["2030-01-07T16:00:00+03:00", "2030-01-08T09:00:00+03:00"],
  ]) assert.throws(() => validateCallback({ callback_from: from, callback_until: until, callback_timezone: "Europe/Moscow" }, now))
})
test("callback rejects invalid timezone, nonexistent wall clock and offset mismatch", () => {
  assert.throws(() => validateCallback({ ...valid(), callback_timezone: "Invalid/Zone" }, now))
  assert.throws(() => validateCallback({ ...valid(), callback_timezone: "Europe/Moscow" }, now))
  assert.throws(() => validateCallback({ ...valid(), callback_from: "2030-02-30T12:00:00+07:00" }, now))
})
test("invitation tokens are validated and stored as deterministic hashes rather than raw values", () => {
  const token = "a".repeat(64)
  assert.equal(tokenHash(token), "ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb")
  for (const invalid of ["", "token", "../private", "z".repeat(64)]) assert.throws(() => tokenHash(invalid))
})
test("expired, consumed, reassigned or unapproved invitations cannot admit customers", () => {
  const company = { invitation_hash: "hash", invitation_expires_at: new Date(now + 1000), status: "approved", manager_id: "manager", customer_id: null }
  assert.doesNotThrow(() => validateInvitation(company, "hash", now))
  for (const change of [{ invitation_expires_at: new Date(now) }, { invitation_expires_at: null }, { customer_id: "customer" },
    { status: "pending" }, { status: "rejected" }, { manager_id: null }, { invitation_hash: null }]) {
    assert.throws(() => validateInvitation({ ...company, ...change }, "hash", now))
  }
  assert.throws(() => validateInvitation(company, "wrong", now))
})
