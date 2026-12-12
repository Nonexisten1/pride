export function smtpConfig(env: NodeJS.ProcessEnv) {
  const { PASSWORD_RESET_ORIGIN, SMTP_HOST, SMTP_USER, SMTP_PASSWORD } = env
  if (!PASSWORD_RESET_ORIGIN || !SMTP_HOST) return null
  const origin = new URL(PASSWORD_RESET_ORIGIN)
  const local = env.NODE_ENV !== "production" && SMTP_HOST === "127.0.0.1" && origin.hostname === "127.0.0.1"
  if (origin.origin !== PASSWORD_RESET_ORIGIN || (!local && (origin.protocol !== "https:" || !SMTP_USER || !SMTP_PASSWORD))) {
    throw new Error("Invalid SMTP configuration")
  }
  return {
    origin,
    local,
    from: SMTP_USER || "test-sender@example.test",
    transport: {
      host: SMTP_HOST,
      port: Number(env.SMTP_PORT ?? "587"),
      connectionTimeout: 5000,
      socketTimeout: 10000,
      ...(local ? {} : { auth: { user: SMTP_USER!, pass: SMTP_PASSWORD! } }),
    },
  }
}
