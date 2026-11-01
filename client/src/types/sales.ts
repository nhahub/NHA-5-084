import type { Carat, Category } from '@/lib/types'

export type TypeKey = 'men' | 'women' | 'neutral' | 'workshop' | 'bullion'

export type CalcField = 'weight' | 'ppg' | 'price'

export interface CartItem {
  key: string
  categoryId: number
  categoryName: string
  categoryType: Category['categoryType']
  typeSlug?: string
  carat: Carat | null
  weightGrams: number
  pricePerGram: number
  price: number
  costPrice?: number | null
  workshopShare?: number
  bullionTypeId?: number | null
  bullionTypeName?: string | null
  weightPerBullion?: number | null
  bullionCount?: number | null
  originalGrams?: number | null
  refinedGrams?: number | null
}

export interface ScrapRow {
  key: string
  name: string
  weight: string
  carat: string
  categoryId: string
  ppg: string
}

export type ReportSub = 'sales' | 'deliveries' | 'purchases' | 'expenses' | 'profit'

export interface EditRow {
  key: string
  id?: number
  typeKey: TypeKey
  categoryId: string
  itemType: string
  carat: string
  weight: string
  ppg: string
  costPrice: string
  price: string
  workshopShare: string
  bullionTypeId: string
  weightPerBullion: string
  bullionCount: string
}

export type ReportPeriod = 'day' | 'month' | 'year' | 'range'
