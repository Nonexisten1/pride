function readEnvironment(env) {
  /** @type {Record<string, string>} */
  const settings = {}
  for (const key of ["DATABASE_URL", "REDIS_URL", "JWT_SECRET", "COOKIE_SECRET", "STORE_CORS", "ADMIN_CORS", "AUTH_CORS"]) {
    if (typeof env[key] !== "string" || !env[key].trim()) {
      throw new Error(`${key} is required`)
    }
    settings[key] = env[key]
  }

  for (const [key, protocols] of [
    ["DATABASE_URL", ["postgres:", "postgresql:"]],
    ["REDIS_URL", ["redis:", "rediss:"]],
  ]) {
    let url
    try { url = new URL(settings[key]) } catch { /* Report the key, never credentials. */ }
    if (!url?.hostname || !protocols.includes(url.protocol)) {
      throw new Error(`${key} must be a valid connection URL`)
    }
  }

  for (const key of ["JWT_SECRET", "COOKIE_SECRET"]) {
    if (settings[key].trim().length < 32 || /replace[-_ ]with/i.test(settings[key])) {
      throw new Error(`${key} must be a generated secret of at least 32 characters`)
    }
  }

  for (const key of ["STORE_CORS", "ADMIN_CORS", "AUTH_CORS"]) {
    for (const origin of settings[key].split(",")) {
      let url
      try { url = new URL(origin) } catch { /* Report the key, never credentials. */ }
      if (!url || !["http:", "https:"].includes(url.protocol) || origin !== url.origin) {
        throw new Error(`${key} must contain comma-separated HTTP origins without paths or credentials`)
      }
    }
  }
  return settings
}

function assertDemoSeedAllowed(env) {
  if (env.NODE_ENV === "production") {
    throw new Error("Demo seeding is forbidden in production")
  }
  if (env.SEED_DEMO !== "true") {
    throw new Error("Set SEED_DEMO=true explicitly for local demonstration data")
  }
}

/** @returns {{ secure: false, sameSite: "lax" } | undefined} */
function sessionCookieOptions(env) {
  if (env.LOCAL_HTTP === undefined || env.LOCAL_HTTP === "false") return
  if (env.LOCAL_HTTP !== "true") throw new Error("LOCAL_HTTP must be true or false")
  for (const key of ["STORE_CORS", "ADMIN_CORS", "AUTH_CORS"]) {
    for (const origin of env[key].split(",")) {
      const url = new URL(origin)
      if (url.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
        throw new Error("LOCAL_HTTP requires loopback HTTP origins only")
      }
    }
  }
  return { secure: false, sameSite: "lax" }
}

module.exports = { readEnvironment, assertDemoSeedAllowed, sessionCookieOptions }
