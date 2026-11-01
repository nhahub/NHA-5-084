import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Tap } from '@/components/motion'
import {
  Gem,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Scale,
  Store,
  Target,
  Truck,
  Users,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/lib/auth'
import { getSocket } from '@/lib/socket'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'

const navItems = [
  { to: '/', label: 'لوحة التحكم', icon: LayoutDashboard, end: true },
  { to: '/branches', label: 'الفروع', icon: Store },
  { to: '/catalog', label: 'الأنواع والأصناف', icon: Package },
]

const adminItems = [
  { to: '/silver-openings', label: 'الوزن الافتتاحي', icon: Scale, end: false },
  { to: '/suppliers', label: 'الموردين', icon: Truck, end: false },
  { to: '/goal-types', label: 'أصناف الأهداف', icon: Target, end: false },
  { to: '/users', label: 'المستخدمين', icon: Users, end: false },
]

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground">
        <Gem className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
      </span>
      <span
        dir="ltr"
        className={cn('font-extrabold tracking-tight text-sidebar-foreground', compact ? 'text-base' : 'text-lg')}
      >
        Elkhalil Silver
      </span>
    </Link>
  )
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth()
  const all = [...navItems, ...(user?.role === 'ADMIN' ? adminItems : [])]
  return (
    <nav className="flex-1 space-y-1">
      {all.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
              isActive
                ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground',
            )
          }
        >
          <item.icon className="h-4.5 w-4.5" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}

function ConnectionBadge() {
  const [connected, setConnected] = useState(false)
  useEffect(() => {
    const s = getSocket()
    const onConnect = () => setConnected(true)
    const onDisconnect = () => setConnected(false)
    s.on('connect', onConnect)
    s.on('disconnect', onDisconnect)
    setConnected(s.connected)
    return () => {
      s.off('connect', onConnect)
      s.off('disconnect', onDisconnect)
    }
  }, [])
  return (
    <Badge variant={connected ? 'default' : 'destructive'} className="gap-1.5">
      <span className={cn('h-2 w-2 rounded-full', connected ? 'bg-emerald-400' : 'bg-white')} />
      {connected ? 'متصل مباشر' : 'غير متصل'}
    </Badge>
  )
}

function UserBlock({ onLogout }: { onLogout: () => void }) {
  const { user } = useAuth()
  return (
    <div className="border-t p-4">
      <div className="mb-3 flex items-center gap-3">
        <Avatar className="h-9 w-9">
          <AvatarFallback>{user?.name?.charAt(0) ?? 'م'}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-sidebar-foreground">{user?.name}</p>
          <p className="truncate text-xs text-sidebar-foreground/70">
            {user?.role === 'ADMIN' ? 'مدير النظام' : 'موظف'} · {user?.phone}
          </p>
        </div>
      </div>
      <Button variant="outline" className="w-full gap-2" onClick={onLogout}>
        <LogOut className="h-4 w-4" />
        تسجيل الخروج
      </Button>
    </div>
  )
}

function MobileNav() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const handleLogout = async () => {
    setOpen(false)
    await logout()
    navigate('/login')
  }

  return (
    <>
      <Tap
        onClick={() => setOpen(true)}
        className="flex h-10 w-10 items-center justify-center rounded-lg border border-input bg-card text-muted-foreground transition-colors hover:text-foreground"
        aria-label="فتح القائمة"
      >
        <Menu className="h-5 w-5" />
      </Tap>

      {createPortal(
        <div
          className={`fixed inset-0 z-[100] lg:hidden ${open ? '' : 'pointer-events-none'}`}
          role="dialog"
          aria-modal="true"
          aria-hidden={!open}
        >
          <motion.div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            initial={false}
            animate={{ opacity: open ? 1 : 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            onClick={() => setOpen(false)}
            aria-hidden
          />
          <motion.div
            className="absolute inset-y-0 right-0 flex w-[85vw] max-w-sm flex-col bg-sidebar shadow-2xl translate-x-0"
            initial={false}
            animate={{ x: open ? 0 : '100%' }}
            transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
          >
            <div className="flex items-center justify-between border-b px-5 py-4">
              <Brand compact />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-input bg-card text-muted-foreground transition-colors hover:text-foreground"
                aria-label="إغلاق القائمة"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              <NavList onNavigate={() => setOpen(false)} />
            </div>
            <div className="pb-[max(0px,env(safe-area-inset-bottom))]">
              <UserBlock onLogout={handleLogout} />
            </div>
          </motion.div>
        </div>,
        document.body,
      )}
    </>
  )
}

export default function AppShell() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <div className="flex min-h-screen">
      <aside className="fixed inset-y-0 right-0 z-30 hidden w-64 flex-col border-l border-sidebar-border bg-sidebar lg:flex">
        <div className="flex items-center border-b px-6 py-5">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          <NavList />
        </div>
        <UserBlock onLogout={handleLogout} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:mr-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <MobileNav />
          </div>
          <div className="hidden lg:block" />
          <div className="flex shrink-0 items-center gap-3">
            <ConnectionBadge />
          </div>
        </header>
        <main className="flex-1 px-4 py-5 sm:px-6 sm:py-6">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
          >
            <Outlet />
          </motion.div>
        </main>
        <footer className="border-t px-6 py-3 text-center text-xs text-muted-foreground">
          <span dir="ltr">Elkhalil Silver</span> — <Separator className="mx-2 inline w-px" /> نسخة 0.1.0
        </footer>
      </div>
    </div>
  )
}