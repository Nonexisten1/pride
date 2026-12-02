const assert = require("node:assert/strict")
const { test } = require("node:test")
const { createHash } = require("node:crypto")
const { Modules } = require("@medusajs/framework/utils")
require("ts-node/register/transpile-only")

// Keep request validation and authorization real. Replace only the Medusa workflow boundary.
const flowsPath = require.resolve("@medusajs/medusa/core-flows")
const flows = require(flowsPath)
const { manage, preview, accept } = (() => {
  const cached = require.cache[flowsPath]
  cached.exports = Object.create(flows, {
    createUserAccountWorkflow: { value: scope => ({ run: scope.createUserAccount }) },
  })
  try {
    return {
      manage: require("../src/api/admin/portal/staff/invitations/route.ts").POST,
      preview: require("../src/api/portal/staff-invitations/route.ts").POST,
      accept: require("../src/api/portal/staff-invitations/accept/route.ts").POST,
    }
  } finally {
    cached.exports = flows
  }
})()

const email = "staff_person@example.test"
const password = "test-manager-password"
const version = invitation => ({
  invitation_id: invitation.invitation_id,
  expires_at: invitation.expires_at.toISOString(),
})
const hash = value => createHash("sha256").update(value).digest("hex")

function fixture() {
  const state = {
    adminRole: "administrator",
    users: [],
    identities: [],
    staff: [],
    locks: [],
    events: [],
  }
  const modules = {
    admission: {
      async listStaffMembers({ user_id }) {
        if (user_id === "admin") return [{ role: state.adminRole }]
        return state.staff.filter(staff => staff.user_id === user_id)
      },
      async listStaffInvitations(filter) {
        const invitation = state.invitation
        return invitation && Object.entries(filter).every(([key, value]) => invitation[key] === value)
          ? [{ ...invitation }]
          : []
      },
      async retrieveStaffInvitation(id) {
        assert.equal(id, state.invitation.id)
        return state.retrievedInvitation ?? { ...state.invitation }
      },
      async createStaffInvitations(data) {
        state.invitation = { id: "invitation", ...data }
        return state.invitation
      },
      async updateStaffInvitations(data) {
        assert.equal(data.id, state.invitation.id)
        Object.assign(state.invitation, data)
        return state.invitation
      },
      async createStaffMembers(staff) {
        if (state.grantError) throw state.grantError
        state.staff.push(staff)
      },
    },
    [Modules.USER]: {
      async listUsers(filter, config) {
        assert.deepEqual(filter, { email: { $ilike: "staff\\_person@example.test" } })
        assert.equal(config.take, 2)
        return state.users
      },
      async deleteUsers(ids) {
        state.events.push(["deleteUsers", ids])
      },
    },
    [Modules.AUTH]: {
      async listProviderIdentities(filter) {
        assert.deepEqual(filter, { provider: "emailpass", entity_id: email })
        return state.identities
      },
      async register(provider, request) {
        state.events.push(["register", provider, request.body])
        return state.registration ?? { success: true, authIdentity: { id: "auth" } }
      },
      async deleteAuthIdentities(ids) {
        state.events.push(["deleteAuthIdentities", ids])
      },
    },
    [Modules.LOCKING]: {
      async execute(key, work) {
        state.locks.push(key)
        const signal = state.abortLock ? AbortSignal.abort(state.abortLock) : new AbortController().signal
        return work(signal)
      },
    },
  }
  async function call(handler, body) {
    let response
    await handler({
      body,
      auth_context: { actor_id: "admin", actor_type: "user" },
      scope: {
        resolve: key => modules[key],
        async createUserAccount({ input }) {
          state.events.push(["createUserAccount", input])
          if (state.workflowError) throw state.workflowError
          return { result: { id: "new-user" } }
        },
      },
    }, { json: result => { response = result } })
    return response
  }
  return {
    state,
    manage: (operation, fields = {}) => call(manage, { email: " STAFF_Person@EXAMPLE.TEST ", operation, ...fields }),
    preview: token => call(preview, { token }),
    accept: (token, fields = {}) => call(accept, {
      token, first_name: " Test ", last_name: " Manager ", password, confirmation: password, ...fields,
    }),
  }
}

test("staff management requires an administrator and confirmation of an existing account", async () => {
  const { state, manage } = fixture()
  state.adminRole = "manager"
  await assert.rejects(manage("issue"), /Access denied/)
  assert.deepEqual(state.locks, [])
  state.adminRole = "administrator"
  await assert.rejects(manage("issue", { email: "not-an-email" }), /Invalid request fields/)
  assert.equal((await manage("lookup")).status, "new")
  assert.equal((await manage("grant")).status, "new")
  state.users = [{ id: "existing" }, { id: "duplicate" }]
  await assert.rejects(manage("lookup"), /Multiple staff accounts/)
  state.users.pop()
  assert.deepEqual(await manage("issue"), { email, status: "unassigned", user_id: "existing" })
  await assert.rejects(manage("grant", { user_id: "another" }), /Confirm the current staff account/)
  assert.deepEqual(await manage("grant", { user_id: "existing" }), { email, status: "manager" })
  assert.deepEqual(await manage("grant", { user_id: "existing" }), { email, status: "manager" })
  assert.deepEqual(state.staff, [{ user_id: "existing", role: "manager" }])
})

test("issuing, replacing and revoking invitations only exposes the currently issued token", async () => {
  const { state, manage, preview } = fixture()
  state.identities = [{ id: "already-registered" }]
  assert.deepEqual(await manage("issue"), { email, status: "email_in_use" })
  state.identities = []
  const issued = await manage("issue")
  assert.equal(issued.status, "pending")
  assert.match(issued.token, /^[a-f0-9]{64}$/)
  assert.equal(state.invitation.token_hash, hash(issued.token))
  assert.equal(Object.values(state.invitation).includes(issued.token), false)
  assert.deepEqual(await preview(issued.token), { email })
  assert.deepEqual(await manage("issue"), {
    email, status: "pending", invitation_id: issued.invitation_id, expires_at: issued.expires_at,
  })
  await assert.rejects(manage("replace", { ...version(issued), invitation_id: "another" }), /Refresh the invitation/)
  state.invitation.expires_at = new Date(Date.now() - 60_000)
  assert.equal((await manage("lookup")).status, "expired")
  await assert.rejects(preview(issued.token), /Invitation is invalid or expired/)
  await assert.rejects(manage("replace", version(issued)), /Refresh the invitation/)
  const updated = await manage("replace", version(await manage("lookup")))
  assert.notEqual(updated.token, issued.token)
  assert.deepEqual(await manage("revoke", version(updated)), { email, status: "revoked" })
  await assert.rejects(manage("replace", version(updated)), /Refresh the invitation/)
  await assert.rejects(preview(updated.token), /Invitation is invalid or expired/)
})

test("activation validates under both locks and creates a manager with the invited email", async () => {
  const { state, manage, preview, accept } = fixture()
  const { token } = await manage("issue")
  state.locks = []
  await assert.rejects(accept(token, { confirmation: "different-password" }), /Invalid request fields/)
  await assert.rejects(accept(token, { first_name: " " }), /Invalid request fields/)
  assert.deepEqual(state.locks, [])
  state.retrievedInvitation = { ...state.invitation, token_hash: null }
  await assert.rejects(accept(token), /Invitation is invalid or expired/)
  state.retrievedInvitation = undefined
  state.users = [{ id: "existing" }]
  await assert.rejects(accept(token), /A staff account already exists/)
  state.users = []
  state.identities = [{ id: "already-registered" }]
  await assert.rejects(accept(token), /Email is already registered/)
  state.identities = []
  state.abortLock = new Error("Lock lost")
  await assert.rejects(accept(token), state.abortLock)
  state.abortLock = undefined
  state.registration = { success: true }
  await assert.rejects(accept(token), /Could not register the account/)
  state.registration = { success: false }
  await assert.rejects(accept(token), /Could not register the account/)
  state.registration = undefined
  state.locks = []
  state.events = []
  assert.deepEqual(await accept(token), { email })
  assert.deepEqual(state.locks, ["portal:staff", `portal:email:${hash(email)}`])
  assert.deepEqual(state.events, [
    ["register", "emailpass", { email, password }],
    ["createUserAccount", { authIdentityId: "auth", userData: { email, first_name: "Test", last_name: "Manager" } }],
  ])
  assert.deepEqual(state.staff, [{ user_id: "new-user", role: "manager" }])
  await assert.rejects(preview(token), /Invitation is invalid or expired/)
})

test("failed account creation or role assignment leaves the invitation usable", async () => {
  const { state, manage, preview, accept } = fixture()
  const { token } = await manage("issue")
  state.workflowError = new Error("Could not create user")
  await assert.rejects(accept(token), state.workflowError)
  assert.deepEqual(state.events.slice(-1), [["deleteAuthIdentities", ["auth"]]])
  assert.deepEqual(await preview(token), { email })
  state.workflowError = undefined
  state.grantError = new Error("Could not assign role")
  await assert.rejects(accept(token), state.grantError)
  assert.deepEqual(state.events.slice(-2), [["deleteAuthIdentities", ["auth"]], ["deleteUsers", ["new-user"]]])
  assert.deepEqual(state.staff, [])
  assert.deepEqual(await preview(token), { email })
})

test("staff invitation migration enforces unique live emails and token hashes", async () => {
  const { Migration20261202120000 } = require("../src/modules/admission/migrations/Migration20261202120000.ts")
  const migration = new Migration20261202120000()
  await migration.up()
  const statements = migration.getQueries()
  assert.match(statements[0], /^create table "portal_staff_invitation"/)
  for (const column of ["email", "token_hash"]) {
    assert.ok(statements.some(sql => sql.startsWith("create unique index") &&
      sql.endsWith(`on "portal_staff_invitation" ("${column}") where deleted_at is null;`)))
  }
  migration.reset()
  await migration.down()
  assert.deepEqual(migration.getQueries(), ['drop table "portal_staff_invitation";'])
})
