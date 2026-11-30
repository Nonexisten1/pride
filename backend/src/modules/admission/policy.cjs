const { createHash } = require("node:crypto")

function wallClock(date, timezone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(date).map(part => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`
}
function validateCallback(input, now = Date.now()) {
  const from = new Date(input.callback_from)
  const until = new Date(input.callback_until)
  for (const [date, original] of [[from, input.callback_from], [until, input.callback_until]]) {
    if (!Number.isFinite(date.getTime()) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/.test(original) ||
      wallClock(date, input.callback_timezone) !== original.slice(0, 19)) {
      throw new Error("Callback date, offset and client timezone must agree")
    }
  }
  const moscowFrom = wallClock(from, "Europe/Moscow")
  const moscowUntil = wallClock(until, "Europe/Moscow")
  const day = new Date(`${moscowFrom.slice(0, 10)}T00:00:00Z`).getUTCDay()
  if (from.getTime() <= now || until <= from || day === 0 || day === 6 ||
    moscowFrom.slice(0, 10) !== moscowUntil.slice(0, 10) ||
    moscowFrom.slice(11) < "08:00:00" || moscowUntil.slice(11) > "17:00:00") {
    throw new Error("Callback must be in the future, Monday–Friday 08:00–17:00 Europe/Moscow")
  }
  return { callback_from: from, callback_until: until, callback_timezone: input.callback_timezone }
}
function tokenHash(token) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) throw new Error("Invalid invitation")
  return createHash("sha256").update(token).digest("hex")
}
function callbackHours() {
  return { timezone: "Europe/Moscow", weekdays: [1, 2, 3, 4, 5], opens: "08:00", closes: "17:00" }
}
function validateInvitation(company, hash, now = Date.now()) {
  if (company.invitation_hash !== hash || company.status !== "approved" || !company.manager_id || company.customer_id || company.disabled_at ||
    !company.invitation_expires_at || new Date(company.invitation_expires_at).getTime() <= now) {
    throw new Error("Invitation is invalid or expired")
  }
}
module.exports = { validateCallback, tokenHash, callbackHours, wallClock, validateInvitation }
