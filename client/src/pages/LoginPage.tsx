import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Loader2, Phone, Lock, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/lib/auth'
import { normalizeDigits } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CrystalLogo } from '@/components/CrystalLogo'
import { Stagger, StaggerItem, EASE_OUT } from '@/components/motion'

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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#FAF8FE] p-4">
      {/* توهجات بنفسجية متدرجة */}
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 80% 60% at 12% -10%, rgba(114,62,195,0.28), transparent 60%), radial-gradient(ellipse 70% 60% at 105% 110%, rgba(196,181,253,0.55), transparent 60%), radial-gradient(ellipse 60% 50% at 60% 40%, rgba(123,60,237,0.1), transparent 65%)',
        }}
      />
      {/* شبكة خفيفة تتلاشى نحو الحواف */}
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(114,62,195,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(114,62,195,0.06) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
          maskImage: 'radial-gradient(ellipse at center, black 30%, transparent 85%)',
          WebkitMaskImage: 'radial-gradient(ellipse at center, black 30%, transparent 85%)',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.45, ease: EASE_OUT }}
        className="relative z-10 w-full max-w-md"
      >
        <div className="overflow-hidden rounded-3xl border border-[#E8E0F4] bg-white shadow-2xl shadow-[#723EC3]/15">
          {/* خط تدرج علوي */}
          <div className="h-1 w-full bg-gradient-to-l from-[#8B5CF6] via-[#723EC3] to-[#C4B5FD]" />

          <div className="p-6 sm:p-8">
            <Stagger className="flex flex-col items-center text-center">
              <StaggerItem>
                <div className="relative mb-5 flex items-center justify-center">
                  <div aria-hidden className="absolute h-24 w-24 rounded-full bg-[#723EC3]/15 blur-2xl" />
                  <motion.div
                    aria-hidden
                    animate={{ scale: [1, 1.04, 1] }}
                    transition={{ duration: 3.5, repeat: Infinity, ease: 'easeInOut' }}
                    className="relative flex h-16 w-16 items-center justify-center rounded-none bg-gradient-to-br from-[#8B5CF6] via-[#723EC3] to-[#4C1D95] shadow-xl shadow-[#723EC3]/30"
                  >
                    <CrystalLogo size={34} />
                  </motion.div>
                </div>
              </StaggerItem>

              <StaggerItem>
                <h1 dir="ltr" className="text-2xl font-extrabold tracking-tight text-[#723EC3]">
                  Elkhalil Silver
                </h1>
              </StaggerItem>

              <StaggerItem>
                <p className="mt-1.5 text-sm text-[#6B7280]">سجّل الدخول برقم الهاتف وكلمة المرور</p>
              </StaggerItem>

              <StaggerItem>
                <div className="mt-5 h-px w-28 bg-gradient-to-r from-transparent via-[#C4B5FD] to-transparent" />
              </StaggerItem>
            </Stagger>

            <form onSubmit={onSubmit} className="mt-7">
              <Stagger className="space-y-4" delay={0.08}>
              <StaggerItem>
                <div className="space-y-2">
                  <Label htmlFor="phone" className="text-[#4C1D95]">
                    رقم الهاتف
                  </Label>
                  <div className="relative">
                    <Phone className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                    <Input
                      id="phone"
                      dir="ltr"
                      className="h-11 rounded-xl border-[#E5DFEF] bg-[#FAF8FE] pr-9 text-[#1A1424] placeholder:text-[#A89BC4] focus-visible:border-[#723EC3] focus-visible:ring-4 focus-visible:ring-[#723EC3]/20"
                      value={phone}
                      onChange={(e) => setPhone(normalizeDigits(e.target.value))}
                      autoComplete="username"
                      required
                    />
                  </div>
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="space-y-2">
                  <Label htmlFor="password" className="text-[#4C1D95]">
                    كلمة المرور
                  </Label>
                  <div className="relative">
                    <Lock className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                    <Input
                      id="password"
                      dir="ltr"
                      type={showPassword ? 'text' : 'password'}
                      className="h-11 rounded-xl border-[#E5DFEF] bg-[#FAF8FE] pl-9 pr-9 text-[#1A1424] placeholder:text-[#A89BC4] focus-visible:border-[#723EC3] focus-visible:ring-4 focus-visible:ring-[#723EC3]/20"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7280] transition-colors hover:text-[#723EC3]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              </StaggerItem>

              <StaggerItem>
                <Button
                  type="submit"
                  size="lg"
                  className="h-11 w-full rounded-xl bg-gradient-to-l from-[#7C3AED] to-[#723EC3] text-[15px] font-semibold text-white shadow-lg shadow-[#723EC3]/30 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-[#723EC3]/40 active:translate-y-0"
                  disabled={loading}
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {loading ? 'جارٍ تسجيل الدخول...' : 'تسجيل الدخول'}
                </Button>
              </StaggerItem>
            </Stagger>
            </form>

            <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-[#6B7280]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#723EC3]/70" />
              بياناتك محمية ومشفرة
            </div>
          </div>
        </div>

        <p dir="ltr" className="mt-4 text-center text-xs text-[#6B7280]/70">
          Elkhalil Silver — نسخة 0.1.0
        </p>
      </motion.div>
    </div>
  )
}