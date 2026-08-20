import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Gem, Loader2, Phone, Lock, Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/lib/auth'
import { normalizeDigits } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { EASE_OUT } from '@/components/motion'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      await login(phone, password)
      toast.success('تم تسجيل الدخول بنجاح')
      navigate('/', { replace: true })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'فشل تسجيل الدخول')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background p-4">
      <div
        aria-hidden
        className="absolute -top-32 -left-32 h-96 w-96 rounded-full bg-[#723EC3]/25 blur-3xl"
      />
      <div
        aria-hidden
        className="absolute -right-32 -bottom-32 h-96 w-96 rounded-full bg-[#C4B5FD]/40 blur-3xl"
      />
      <div
        aria-hidden
        className="absolute top-1/3 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-[#7C3AED]/10 blur-3xl"
      />

      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: EASE_OUT }}
        className="relative z-10 w-full max-w-md"
      >
        <div className="rounded-3xl border border-border bg-card p-6 shadow-xl shadow-[#723EC3]/10 sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="relative mb-5 flex items-center justify-center">
              <div className="absolute h-20 w-20 rounded-full border border-[#723EC3]/40" />
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary shadow-lg shadow-primary/25">
                <Gem className="h-8 w-8 text-primary-foreground" />
              </div>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              <span dir="ltr" className="font-bold">
                Elkhalil Silver
              </span>
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              سجّل الدخول برقم الهاتف وكلمة المرور
            </p>
          </div>

          <form onSubmit={onSubmit} className="mt-7 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="phone" className="text-foreground">
                رقم الهاتف
              </Label>
              <div className="relative">
                <Phone className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="phone"
                  dir="ltr"
                  className="h-11 rounded-xl bg-background pr-9 text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/40"
                  placeholder="01000000000"
                  value={phone}
                  onChange={(e) => setPhone(normalizeDigits(e.target.value))}
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="password" className="text-foreground">
                كلمة المرور
              </Label>
              <div className="relative">
                <Lock className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  dir="ltr"
                  className="h-11 rounded-xl bg-background pl-9 pr-9 text-foreground placeholder:text-muted-foreground focus-visible:ring-primary/40"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              className="h-11 w-full rounded-xl text-[15px] font-semibold"
              disabled={loading}
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? 'جارٍ تسجيل الدخول...' : 'تسجيل الدخول'}
            </Button>

            <p className="text-center text-xs text-muted-foreground">
              الأدمن الافتراضي: 01000000000 / Admin@123
            </p>
          </form>
        </div>
      </motion.div>
    </div>
  )
}