"use client"

import type { Map as LeafletMap } from "leaflet"
import "leaflet/dist/leaflet.css"
import { useEffect, useRef, useState } from "react"

const address = "Пенза, улица Гагарина, 11, литера Э"
const mapLabel = "улица Гагарина, 11"
const directions = `https://yandex.ru/maps/?rtext=~${encodeURIComponent(address)}&rtt=auto`
const office: [number, number] = [53.223937, 44.999999]

export function HomeMap() {
  const canvas = useRef<HTMLDivElement>(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    const element = canvas.current
    if (!element) return

    let active = true
    let map: LeafletMap | undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()

      void import("leaflet").then(({ control, divIcon, map: createMap, marker, tileLayer }) => {
        if (!active) return

        map = createMap(element, { scrollWheelZoom: false, zoomControl: false }).setView(office, 17)
        control.zoom({ position: "topright", zoomInTitle: "Увеличить масштаб", zoomOutTitle: "Уменьшить масштаб" }).addTo(map)
        map.attributionControl.setPrefix(false)

        const tiles = tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          referrerPolicy: "strict-origin-when-cross-origin",
        })
        let tileLoaded = false
        tiles.on("tileload", () => {
          tileLoaded = true
          setUnavailable(false)
        })
        tiles.on("load", () => { if (!tileLoaded) setUnavailable(true) })
        tiles.addTo(map)

        marker(office, {
          title: "Офис Прайд",
          icon: divIcon({ className: "pride-map-pin", iconSize: [32, 38], iconAnchor: [16, 38], popupAnchor: [0, -32], tooltipAnchor: [18, -22] }),
        }).addTo(map)
          .bindTooltip(mapLabel, { permanent: true, direction: "right", className: "pride-map-label", opacity: 1 })
          .bindPopup(address)
      }).catch(() => { if (active) setUnavailable(true) })
    })
    observer.observe(element)

    return () => {
      active = false
      observer.disconnect()
      map?.remove()
    }
  }, [])

  return (
    <section className="pride-wrap pride-map" aria-label="Карта проезда">
      <div className="pride-map-surface">
        <div ref={canvas} className="pride-map-canvas" role="group" aria-label={address} />
        {unavailable && <p className="pride-map-status" role="status">Карта временно недоступна.</p>}
      </div>
      <div className="pride-map-details">
        <span>{address}</span>
        <a href={directions}>Построить маршрут</a>
      </div>
    </section>
  )
}
