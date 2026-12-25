"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { useFavorites } from "../favorites/provider"

export function RemoveFavorite({ id, title }: { id: string; title: string }) {
  const { ids, disabled, toggle, error, sync } = useFavorites()
  const router = useRouter()
  const removed = !disabled && !error && !ids.has(id)
  useEffect(() => {
    if (removed) router.refresh()
  }, [removed, router])
  if (error) return <button type="button" onClick={sync}>Обновить избранное</button>
  return <button type="button" className="saved-remove" disabled={disabled || removed} onClick={() => toggle(id)}
    aria-label={`Убрать из избранного: ${title}`}><span className="sr-only">Убрать из избранного</span></button>
}
