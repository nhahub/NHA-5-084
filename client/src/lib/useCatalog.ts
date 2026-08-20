import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api'
import { getSocket } from './socket'
import type { Category, SystemType } from './types'

export function useCatalog() {
  const [types, setTypes] = useState<SystemType[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const [t, c] = await Promise.all([
        api.get<{ items: SystemType[] }>('/catalog/types'),
        api.get<{ items: Category[] }>('/catalog/categories'),
      ])
      setTypes(t.items)
      setCategories(c.items)
    } catch {
      /* ignore */
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    const s = getSocket()
    s.on('catalog:updated', refresh)
    return () => {
      s.off('catalog:updated', refresh)
    }
  }, [refresh])

  const workshopCategories = useMemo(
    () => categories.filter((c) => c.categoryType === 'WORKSHOP'),
    [categories],
  )

  return { types, categories, workshopCategories, loading, refresh }
}