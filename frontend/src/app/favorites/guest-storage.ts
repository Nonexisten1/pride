export const guestFavoritesKey = "pride-guest-favorites"

export function readGuestFavorites(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(guestFavoritesKey) ?? "[]")
    return Array.isArray(value) ? [...new Set<string>(value.filter(id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id)))] : []
  } catch {
    return []
  }
}

export function writeGuestFavorites(ids: string[]) {
  try {
    if (ids.length) window.localStorage.setItem(guestFavoritesKey, JSON.stringify(ids))
    else window.localStorage.removeItem(guestFavoritesKey)
  } catch {
    // The guest can still use favorites for the current page if storage is blocked.
  }
}
