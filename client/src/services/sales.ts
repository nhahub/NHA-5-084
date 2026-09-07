import { api } from '@/lib/api'
import type {
  BullionStockItem,
  DetailedReport,
  ExpenseCategory,
  PagedExpenses,
  PagedSales,
  PagedScrapDeliveries,
  PagedScrapPurchases,
  ProfitReport,
  ProfitType,
  ReportMovementKind,
  ReportSummary,
  ScrapDelivery,
  ScrapDeliverySource,
  ScrapPurchase,
} from '@/lib/types'

export interface DateRangeParams {
  from?: string | null
  to?: string | null
}

export const salesApi = {
  create(branchId: number, payload: unknown) {
    return api.post(`/branches/${branchId}/sales`, payload)
  },
  edit(branchId: number, saleId: number, payload: unknown) {
    return api.patch(`/branches/${branchId}/sales/${saleId}`, payload)
  },
  returnSale(branchId: number, saleId: number, payload: unknown) {
    return api.post(`/branches/${branchId}/sales/${saleId}/return`, payload)
  },
  returnItem(branchId: number, saleId: number, itemId: number, payload: unknown) {
    return api.post(`/branches/${branchId}/sales/${saleId}/items/${itemId}/return`, payload)
  },
  complete(branchId: number, saleId: number, payload?: unknown) {
    return api.post(`/branches/${branchId}/sales/${saleId}/complete`, payload ?? {})
  },
  list(
    branchId: number,
    params: {
      page?: number
      limit?: number
      search?: string
      reservedOnly?: boolean
      hasReturns?: boolean
      from?: string | null
      to?: string | null
      status?: string
    } = {},
  ) {
    const q = new URLSearchParams()
    if (params.page) q.set('page', String(params.page))
    if (params.limit) q.set('limit', String(params.limit))
    if (params.search) q.set('search', params.search)
    if (params.reservedOnly) q.set('reservedOnly', 'true')
    if (params.hasReturns) q.set('hasReturns', 'true')
    if (params.from) q.set('from', params.from)
    if (params.to) q.set('to', params.to)
    if (params.status) q.set('status', params.status)
    const qs = q.toString()
    return api.get<PagedSales>(`/branches/${branchId}/sales${qs ? `?${qs}` : ''}`)
  },
}

export const scrapPurchasesApi = {
  create(branchId: number, payload: unknown) {
    return api.post(`/branches/${branchId}/scrap-purchases`, payload)
  },
  list(branchId: number, params: { page?: number; limit?: number; from?: string | null; to?: string | null } = {}) {
    const q = new URLSearchParams()
    if (params.page) q.set('page', String(params.page))
    if (params.limit) q.set('limit', String(params.limit))
    if (params.from) q.set('from', params.from)
    if (params.to) q.set('to', params.to)
    const qs = q.toString()
    return api.get<PagedScrapPurchases>(`/branches/${branchId}/scrap-purchases${qs ? `?${qs}` : ''}`)
  },
}

export const scrapDeliveriesApi = {
  avgCost(branchId: number, sourceType: ScrapDeliverySource) {
    return api.get<{ avgCost: number }>(
      `/branches/${branchId}/scrap-deliveries/avg-cost?sourceType=${sourceType}`,
    )
  },
  create(branchId: number, payload: unknown) {
    return api.post(`/branches/${branchId}/scrap-deliveries`, payload)
  },
  list(branchId: number, params: { page?: number; limit?: number; from?: string | null; to?: string | null } = {}) {
    const q = new URLSearchParams()
    if (params.page) q.set('page', String(params.page))
    if (params.limit) q.set('limit', String(params.limit))
    if (params.from) q.set('from', params.from)
    if (params.to) q.set('to', params.to)
    const qs = q.toString()
    return api.get<PagedScrapDeliveries>(`/branches/${branchId}/scrap-deliveries${qs ? `?${qs}` : ''}`)
  },
}

export const expensesApi = {
  create(branchId: number, payload: unknown) {
    return api.post(`/branches/${branchId}/expenses`, payload)
  },
  remove(branchId: number, expenseId: number) {
    return api.delete(`/branches/${branchId}/expenses/${expenseId}`)
  },
  list(branchId: number, params: { page?: number; limit?: number; from?: string | null; to?: string | null } = {}) {
    const q = new URLSearchParams()
    if (params.page) q.set('page', String(params.page))
    if (params.limit) q.set('limit', String(params.limit))
    if (params.from) q.set('from', params.from)
    if (params.to) q.set('to', params.to)
    const qs = q.toString()
    return api.get<PagedExpenses>(`/branches/${branchId}/expenses${qs ? `?${qs}` : ''}`)
  },
}

export const reportsApi = {
  profit(branchId: number, params: { from?: string | null; to?: string | null; type?: 'all' | ProfitType }) {
    const q = new URLSearchParams()
    if (params.from) q.set('from', params.from)
    if (params.to) q.set('to', params.to)
    if (params.type) q.set('type', params.type)
    const qs = q.toString()
    return api.get<ProfitReport>(`/branches/${branchId}/reports/profit${qs ? `?${qs}` : ''}`)
  },
  detailed(branchId: number, params: { from?: string | null; to?: string | null }) {
    const q = new URLSearchParams()
    if (params.from) q.set('from', params.from)
    if (params.to) q.set('to', params.to)
    const qs = q.toString()
    return api.get<DetailedReport>(`/branches/${branchId}/reports/detailed${qs ? `?${qs}` : ''}`)
  },
  summary(branchId: number, params: { from?: string | null; to?: string | null }) {
    const q = new URLSearchParams()
    if (params.from) q.set('from', params.from)
    if (params.to) q.set('to', params.to)
    const qs = q.toString()
    return api.get<ReportSummary>(`/branches/${branchId}/reports/summary${qs ? `?${qs}` : ''}`)
  },
}

export const branchRefsApi = {
  bullions(branchId: number) {
    return api.get<BullionStockItem[]>(`/branches/${branchId}/bullions`)
  },
  silverAvgCosts(branchId: number) {
    return api.get<Record<string, number>>(`/branches/${branchId}/silver/avg-costs`)
  },
}

export type { ExpenseCategory, ReportMovementKind, ScrapDelivery, ScrapPurchase }