export type CatalogPhoto = { url: string; alt: string | null }

export type CatalogVariant = {
  id: string
  title: string
  sku: string
  items_per_pack: number
  packs_per_box: number
  items_per_box: number
  color?: { id: string; label: string; hex: string | null }
  images?: CatalogPhoto[]
}

export type PublicProduct = {
  id: string
  handle: string
  title: string
  description: string | null
  categories?: { id: string; name: string; rank: number }[]
  images: [CatalogPhoto, ...CatalogPhoto[]]
  variants: [CatalogVariant, ...CatalogVariant[]]
}

export type PublicCatalogPage = { products: PublicProduct[]; next_offset: number | null }
