import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { getSocket } from './socket'
import type { Branch } from './types'

export function useBranches() {
  const [branches, setBranches] = useState<Branch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const data = await api.get<{ items: Branch[] }>('/branches')
      setBranches(data.items)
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
    const onSilver = (p: { branchId: number; silver: Branch['silver']; avgSilverPrice?: number | null }) => {
      setBranches((prev) =>
        prev.map((b) =>
          b.id === p.branchId
            ? { ...b, silver: p.silver, avgSilverPrice: p.avgSilverPrice ?? b.avgSilverPrice }
            : b,
        ),
      )
    }
    const onBranchCreated = (b: Branch) =>
      setBranches((prev) => (prev.some((x) => x.id === b.id) ? prev : [...prev, b]))
    const onBranchUpdated = (b: Branch) =>
      setBranches((prev) => prev.map((x) => (x.id === b.id ? { ...x, name: b.name } : x)))
    const onBranchDeleted = (p: { id: number }) =>
      setBranches((prev) => prev.filter((x) => x.id !== p.id))

    s.on('silver:updated', onSilver)
    s.on('branch:created', onBranchCreated)
    s.on('branch:updated', onBranchUpdated)
    s.on('branch:deleted', onBranchDeleted)
    s.on('user:updated', refresh)
    return () => {
      s.off('silver:updated', onSilver)
      s.off('branch:created', onBranchCreated)
      s.off('branch:updated', onBranchUpdated)
      s.off('branch:deleted', onBranchDeleted)
      s.off('user:updated', refresh)
    }
  }, [refresh])

  return { branches, loading, error, refresh }
}