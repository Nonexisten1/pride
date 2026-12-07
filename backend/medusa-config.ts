import { defineConfig, loadEnv } from "@medusajs/framework/utils"
import { readEnvironment, sessionCookieOptions } from "./src/config/environment.cjs"

loadEnv(process.env.NODE_ENV || "development", process.cwd())
const env = readEnvironment(process.env)
const fileBaseUrl = process.env.MEDUSA_FILE_BASE_URL

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: env.DATABASE_URL,
    redisUrl: env.REDIS_URL,
    cookieOptions: sessionCookieOptions(process.env),
    http: {
      storeCors: env.STORE_CORS,
      adminCors: env.ADMIN_CORS,
      authCors: env.AUTH_CORS,
      jwtSecret: env.JWT_SECRET,
      cookieSecret: env.COOKIE_SECRET,
    },
  },
  modules: [
    { resolve: "./src/modules/admission" },
    ...(fileBaseUrl ? [{
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [{
          resolve: "@medusajs/medusa/file-local",
          id: "local",
          options: { backend_url: fileBaseUrl },
        }],
      },
    }] : []),
    {
      resolve: "@medusajs/medusa/locking",
      options: {
        providers: [{
          resolve: "@medusajs/medusa/locking-redis",
          id: "locking-redis",
          is_default: true,
          options: { redisUrl: env.REDIS_URL },
        }],
      },
    },
    {
      resolve: "@medusajs/medusa/event-bus-redis",
      options: { redisUrl: env.REDIS_URL },
    },
    {
      resolve: "@medusajs/medusa/workflow-engine-redis",
      options: { redis: { redisUrl: env.REDIS_URL } },
    },
  ],
})
