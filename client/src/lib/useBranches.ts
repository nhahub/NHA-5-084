import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { EVENTS } from './events'
import { getSocket } from './socket'
import type { Branch } from './types'

type StockEvent = { branchId: number; type: 'MEN' | 'WOMEN' | 'SCRAP'; currentGrams: number }

function patchSilver(b: Branch, e: StockEvent): Branch {
  if (!b.silver) return b
  const key = e.type === 'MEN' ? 'menGrams' : e.type === 'WOMEN' ? 'womenGrams' : 'kasrGrams'
  return { ...b, silver: { ...b.silver, [key]: e.currentGrams } }
}

function sortBranches(list: Branch[]): Branch[] {
  return [...list].sort((a, b) => (a.branchOrder ?? a.id) - (b.branchOrder ?? b.id))
}

export function useBranches() {
  const [branches, setBranches] = useState<Branch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const data = await api.get<{ items: Branch[] }>('/branches')
      setBranches(sortBranches(data.items))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حدث خطأ')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    const s = getSocket()
    const onSilver = (p: StockEvent | { branchId: number; stock: StockEvent }) => {
      const ev = 'stock' in p ? p.stock : p
      setBranches((prev) => prev.map((b) => (b.id === ev.branchId ? patchSilver(b, ev) : b)))
    }
    const onBranchCreated = (b: Branch) =>
      setBranches((prev) => (prev.some((x) => x.id === b.id) ? prev : sortBranches([...prev, b])))
    const onBranchUpdated = (b: Branch) =>
      setBranches((prev) =>
        sortBranches(prev.map((x) => (x.id === b.id ? { ...x, name: b.name, branchOrder: b.branchOrder ?? x.branchOrder } : x))),
      )
    const onBranchDeleted = (p: { id: number }) =>
      setBranches((prev) => prev.filter((x) => x.id !== p.id))

    // تغيّر في السبائك (بيع/تحويل/إضافة/حذف): البولي-ishجrams يأتي من /branches فقط → أعد الجلب
    const onBullion = (p: { branchId?: number }) => {
      if (p.branchId != null) refresh()
    }

    s.on(EVENTS.SILVER_STOCK_UPDATED, onSilver)
    s.on(EVENTS.BULLION_UPDATED, onBullion)
    s.on(EVENTS.BRANCH_CREATED, onBranchCreated)
    s.on(EVENTS.BRANCH_UPDATED, onBranchUpdated)
    s.on(EVENTS.BRANCH_DELETED, onBranchDeleted)
    s.on(EVENTS.USER_UPDATED, refresh)
    return () => {
      s.off(EVENTS.SILVER_STOCK_UPDATED, onSilver)
      s.off(EVENTS.BULLION_UPDATED, onBullion)
      s.off(EVENTS.BRANCH_CREATED, onBranchCreated)
      s.off(EVENTS.BRANCH_UPDATED, onBranchUpdated)
      s.off(EVENTS.BRANCH_DELETED, onBranchDeleted)
      s.off(EVENTS.USER_UPDATED, refresh)
    }
  }, [refresh])

  return { branches, loading, error, refresh }
}