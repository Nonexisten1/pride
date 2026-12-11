"use server"

import { portal, session } from "../../lib/portal"
import { favoritesSessionKey } from "./session-key"

type FavoritesMutation =
  | { operation: "merge"; product_ids: string[] }
  | { operation: "set"; product_id: string; favorite: boolean }

export async function accountFavorites(expectedSession: string, body?: FavoritesMutation) {
  const token = await session("customer")
  if (!token || favoritesSessionKey(token) !== expectedSession) return null
  try {
    const { product_ids } = await portal<{ product_ids: string[] }>("/portal/favorites", { token, body })
    return Array.isArray(product_ids) ? product_ids : null
  } catch {
    return null
  }
}
