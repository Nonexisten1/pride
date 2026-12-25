"use client"

import { useEffect, useId, useRef, useState, type ReactNode } from "react"

export function HeaderMenu({ label, trigger, children, className }: {
  label: string; trigger: ReactNode; children: ReactNode; className: string
}) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<"hover" | "click" | null>(null)
  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(null)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return
      if (root.current?.contains(document.activeElement)) root.current.querySelector("button")?.focus()
      setOpen(null)
    }
    document.addEventListener("pointerdown", outside)
    document.addEventListener("keydown", escape)
    return () => {
      document.removeEventListener("pointerdown", outside)
      document.removeEventListener("keydown", escape)
    }
  }, [open])

  return <div ref={root} className={`header-menu ${className}`}
    onPointerEnter={event => { if (event.pointerType === "mouse") setOpen(value => value ?? "hover") }}
    onPointerLeave={() => { if (open === "hover" && !root.current?.contains(document.activeElement)) setOpen(null) }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null) }}>
    <button type="button" aria-label={label} aria-controls={id} aria-expanded={!!open}
      onClick={() => setOpen(open === "click" ? null : "click")}>{trigger}</button>
    <div id={id} hidden={!open} className="header-panel" onClick={() => setOpen(null)}>{children}</div>
  </div>
}
