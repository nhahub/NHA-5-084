import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, onAuthExpired } from './api'
import { clearTokens, getAccessToken, getRefreshToken, saveTokens } from './token'
import { connectSocket, disconnectSocket } from './socket'
import type { User } from './types'

interface AuthResponse {
  user: User
  accessToken: string
  refreshToken: string
}

interface AuthContextValue {
  user: User | null
  loading: boolean
  login: (phone: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    if (!getAccessToken()) {
      setLoading(false)
      return
    }

    api
      .get<{ user: User }>('/auth/me')
      .then(({ user }) => {
        if (!active) return
        setUser(user)
        connectSocket()
      })
      .catch(() => {
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    const off = onAuthExpired(() => {
      setUser(null)
      disconnectSocket()
    })
    return () => {
      active = false
      off()
    }
  }, [])

  async function login(phone: string, password: string) {
    const data = await api.post<AuthResponse>('/auth/login', { phone, password })
    saveTokens(data.accessToken, data.refreshToken)
    setUser(data.user)
    connectSocket()
  }

  async function logout() {
    try {
      await api.post('/auth/logout', { refreshToken: getRefreshToken() ?? undefined })
    } catch {
      /* ignore */
    }
    clearTokens()
    setUser(null)
    disconnectSocket()
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}