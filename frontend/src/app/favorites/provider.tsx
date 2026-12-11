"use client"

import { createContext, startTransition, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { accountFavorites } from "./actions"
import { guestFavoritesKey, readGuestFavorites, writeGuestFavorites } from "./guest-storage"

type Favorites = {
  ids: ReadonlySet<string>
  disabled: boolean
  error: boolean
  toggle: (id: string) => void
  sync: () => void
}

const FavoritesContext = createContext<Favorites>({
  ids: new Set<string>(), disabled: true, error: false, toggle: () => {}, sync: () => {},
})
export const useFavorites = () => useContext(FavoritesContext)

export function FavoritesProvider({ sessionKey, children }: { sessionKey?: string; children: ReactNode }) {
  const [ids, setIds] = useState<string[] | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const inFlight = useRef(false)

  const run = useCallback((task: () => Promise<string[] | null>) => {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    startTransition(async () => {
      let result: string[] | null = null
      try {
        result = await task()
      } catch {
        // A dropped Server Action request should be retryable too.
      } finally {
        setIds(result)
        setError(result === null)
        setPending(false)
        inFlight.current = false
      }
    })
  }, [])

  const sync = useCallback(() => {
    if (!sessionKey) {
      setIds(readGuestFavorites())
      return
    }
    run(async () => {
      const guestIds = readGuestFavorites()
      if (!guestIds.length) return accountFavorites(sessionKey)
      const result = await accountFavorites(sessionKey, { operation: "merge", product_ids: guestIds })
      if (result === null) return null
      const confirmed = new Set(result)
      if (!guestIds.every(id => confirmed.has(id))) return null
      // A different tab may have added more guest marks during the request.
      const imported = new Set(guestIds)
      writeGuestFavorites(readGuestFavorites().filter(id => !imported.has(id)))
      return result
    })
  }, [run, sessionKey])

  useEffect(() => {
    sync()
    const onStorage = (event: StorageEvent) => {
      if (event.key === guestFavoritesKey || event.key === null) sync()
    }
    window.addEventListener("storage", onStorage)
    window.addEventListener("focus", sync)
    return () => {
      window.removeEventListener("storage", onStorage)
      window.removeEventListener("focus", sync)
    }
  }, [sync])

  function toggle(id: string) {
    if (!ids || inFlight.current) return
    const favorite = !ids.includes(id)
    if (sessionKey) {
      run(() => accountFavorites(sessionKey, { operation: "set", product_id: id, favorite }))
    } else {
      const next = favorite ? [...ids, id] : ids.filter(value => value !== id)
      writeGuestFavorites(next)
      setIds(next)
    }
  }

  return <FavoritesContext value={{ ids: new Set(ids ?? []), disabled: ids === null || pending, error, toggle, sync }}>
    {children}
  </FavoritesContext>
}
