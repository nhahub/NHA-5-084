import { lazy, Suspense, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import {
  BarChart3,
  Boxes,
  Eye,
  EyeOff,
  Gem,
  Loader2,
  Lock,
  Phone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/lib/auth'
import { normalizeDigits } from '@/lib/format'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Stagger, StaggerItem, EASE_OUT } from '@/components/motion'

// المشهد الثلاثي الأبعاد يُحمَّل كحزمة منفصلة حتى يظهر النموذج فورًا
const SilverScene = lazy(() => import('@/components/login/SilverScene'))

const HIGHLIGHTS = [
  { icon: Boxes, title: 'مخزون لحظي', text: 'أرصدة الفضة والسبائك متزامنة بين الفروع' },
  { icon: BarChart3, title: 'تقارير دقيقة', text: 'أرباح وتكلفة متوسطة محسوبة من الحركات' },
  { icon: ShieldCheck, title: 'صلاحيات محكمة', text: 'كل موظف يرى فرعه، وكل عملية مسجّلة' },
]

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (loading) return
    setError(null)
    setLoading(true)
    try {
      await login(phone, password)
      toast.success('تم تسجيل الدخول بنجاح')
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل تسجيل الدخول')
    } finally {
      setLoading(false)
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-white lg:grid lg:grid-cols-[1.08fr_1fr]">
        {/* ── لوحة العلامة + المشهد ثلاثي الأبعاد ── */}
        <aside className="relative isolate flex min-h-[17rem] flex-col justify-between overflow-hidden bg-[#150F1F] px-6 py-7 sm:px-10 lg:min-h-screen lg:px-14 lg:py-12">
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 70% 55% at 20% 0%, rgba(114,62,195,0.55), transparent 65%), radial-gradient(ellipse 65% 60% at 100% 100%, rgba(76,29,149,0.55), transparent 62%)',
            }}
          />
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(196,181,253,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(196,181,253,0.07) 1px, transparent 1px)',
              backgroundSize: '56px 56px',
              maskImage: 'radial-gradient(ellipse at 45% 40%, black 20%, transparent 78%)',
              WebkitMaskImage: 'radial-gradient(ellipse at 45% 40%, black 20%, transparent 78%)',
            }}
          />

          <Suspense fallback={null}>
            <SilverScene className="absolute inset-0" />
          </Suspense>

          {/* تلاشٍ للقراءة فوق المشهد */}
          <div
            aria-hidden
            className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_45%,transparent_0%,rgba(21,15,31,0.55)_100%)]"
          />

          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="relative z-10 flex items-center gap-3"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20 backdrop-blur-sm">
              <Gem className="h-5.5 w-5.5 text-[#DDD3FA]" />
            </span>
            <div className="leading-tight">
              <p dir="ltr" className="text-lg font-extrabold tracking-tight text-white">
                Elkhalil Silver
              </p>
              <p className="text-[11px] font-medium tracking-[0.22em] text-[#B9A7E6]">نظام إدارة الصاغة</p>
            </div>
          </motion.div>

          <div className="relative z-10 mt-10 hidden max-w-md lg:block">
            <Stagger delay={0.1}>
              <StaggerItem>
                <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-medium text-[#D6C9F2] backdrop-blur-sm">
                  <Sparkles className="h-3.5 w-3.5" />
                  نسخة 0.1.0 — تشغيل مباشر
                </span>
              </StaggerItem>
              <StaggerItem>
                <h2 className="mt-5 text-3xl font-extrabold leading-snug text-white xl:text-[2.6rem]">
                  إدارة الفضة
                  <span className="block bg-gradient-to-l from-[#E9E3FA] via-[#C4B5FD] to-[#8B5CF6] bg-clip-text text-transparent">
                    بلمسة من الدقّة
                  </span>
                </h2>
              </StaggerItem>
              <StaggerItem>
                <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#B9A7E6]">
                  مبيعات، مخزون بالعيار والصنف، كسر وسبائك، فواتير موردين وتقارير أرباح — في مكان واحد
                  لكل فروعك.
                </p>
              </StaggerItem>
            </Stagger>

            <div className="mt-9 grid gap-3">
              {HIGHLIGHTS.map((item, index) => (
                <motion.div
                  key={item.title}
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.4, ease: EASE_OUT, delay: 0.35 + index * 0.08 }}
                  className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 backdrop-blur-sm"
                >
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#8B5CF6]/15 text-[#C4B5FD] ring-1 ring-inset ring-[#8B5CF6]/30">
                    <item.icon className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#A99BD0]">{item.text}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.5 }}
            className="relative z-10 mt-8 text-[11px] text-white/35 lg:mt-0"
          >
            © {new Date().getFullYear()} Elkhalil Silver — جميع الحقوق محفوظة
          </motion.p>
        </aside>

        {/* ── نموذج الدخول ── */}
        <main className="relative flex items-center justify-center px-5 py-12 sm:px-10 lg:px-12">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 60% 45% at 100% 0%, rgba(196,181,253,0.28), transparent 65%), radial-gradient(ellipse 55% 45% at 0% 100%, rgba(139,92,246,0.14), transparent 65%)',
            }}
          />

          <motion.div
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE_OUT, delay: 0.05 }}
            className="w-full max-w-[26rem]"
          >
            <div className="mb-8 flex items-center gap-2.5 lg:hidden">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#8B5CF6] via-[#723EC3] to-[#4C1D95] shadow-lg shadow-[#723EC3]/25">
                <Gem className="h-4.5 w-4.5 text-white" />
              </span>
              <span dir="ltr" className="text-base font-extrabold tracking-tight text-[#4C1D95]">
                Elkhalil Silver
              </span>
            </div>

            <h1 className="text-[1.7rem] font-extrabold tracking-tight text-[#241636]">مرحبًا بعودتك</h1>
            <p className="mt-2 text-sm text-[#6B7280]">
              سجّل الدخول بحسابك لمتابعة مبيعات ومخزون فرعك.
            </p>

            <form onSubmit={onSubmit} className="mt-8" noValidate>
              <Stagger className="space-y-5" delay={0.1}>
                <StaggerItem>
                  <div className="space-y-2">
                    <Label htmlFor="phone" className="text-[13px] font-semibold text-[#3B2A5B]">
                      رقم الهاتف
                    </Label>
                    <div className="group relative">
                      <Phone className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9C90B8] transition-colors group-focus-within:text-[#723EC3]" />
                      <Input
                        id="phone"
                        dir="ltr"
                        inputMode="tel"
                        autoComplete="username"
                        placeholder="01xxxxxxxxx"
                        className="h-12 rounded-xl border-[#E5DFEF] bg-[#FAF8FE] pl-3.5 pr-11 text-[15px] font-medium tracking-wide text-[#1A1424] placeholder:font-normal placeholder:text-[#A89BC4] transition-all focus-visible:border-[#723EC3] focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-[#723EC3]/15"
                        value={phone}
                        onChange={(e) => {
                          setPhone(normalizeDigits(e.target.value))
                          if (error) setError(null)
                        }}
                        disabled={loading}
                        required
                      />
                    </div>
                  </div>
                </StaggerItem>

                <StaggerItem>
                  <div className="space-y-2">
                    <Label htmlFor="password" className="text-[13px] font-semibold text-[#3B2A5B]">
                      كلمة المرور
                    </Label>
                    <div className="group relative">
                      <Lock className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9C90B8] transition-colors group-focus-within:text-[#723EC3]" />
                      <Input
                        id="password"
                        dir="ltr"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="••••••••"
                        className="h-12 rounded-xl border-[#E5DFEF] bg-[#FAF8FE] pl-11 pr-11 text-[15px] text-[#1A1424] placeholder:text-[#A89BC4] transition-all focus-visible:border-[#723EC3] focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-[#723EC3]/15"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value)
                          if (error) setError(null)
                        }}
                        disabled={loading}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        className="absolute left-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#9C90B8] transition-colors hover:bg-[#F3EDFB] hover:text-[#723EC3]"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </StaggerItem>

                <StaggerItem>
                  <AnimatePresence initial={false}>
                    {error && (
                      <motion.div
                        key="login-error"
                        role="alert"
                        initial={{ opacity: 0, height: 0, y: -4 }}
                        animate={{ opacity: 1, height: 'auto', y: 0 }}
                        exit={{ opacity: 0, height: 0, y: -4 }}
                        transition={{ duration: 0.22, ease: EASE_OUT }}
                        className="overflow-hidden"
                      >
                        <div className="mb-1 flex items-start gap-2 rounded-xl border border-[#F3C9C9] bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] font-medium text-[#B42318]">
                          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>{error}</span>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <Button
                    type="submit"
                    size="lg"
                    disabled={loading}
                    aria-busy={loading}
                    className="group relative h-12 w-full overflow-hidden rounded-xl bg-gradient-to-l from-[#7C3AED] via-[#723EC3] to-[#5B21B6] text-[15px] font-semibold text-white shadow-[0_10px_26px_-10px_rgba(114,62,195,0.8)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_32px_-10px_rgba(114,62,195,0.9)] active:translate-y-0 disabled:translate-y-0 disabled:opacity-80"
                  >
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-0 -translate-x-full bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.28),transparent)] transition-transform duration-700 group-hover:translate-x-full"
                    />
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        جارٍ تسجيل الدخول...
                      </>
                    ) : (
                      'تسجيل الدخول'
                    )}
                  </Button>
                </StaggerItem>
              </Stagger>
            </form>

            <p className="mt-5 text-center text-xs leading-relaxed text-[#8B80A3]">
              نسيت كلمة المرور؟ تواصل مع مدير النظام لإعادة تعيينها.
            </p>

            <div className="mt-8 flex items-center gap-3">
              <span className="h-px flex-1 bg-gradient-to-l from-transparent via-[#E8E0F4] to-transparent" />
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#A89BC4]">
                <ShieldCheck className="h-3.5 w-3.5" />
                اتصال مشفّر · جلسة محمية
              </span>
              <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#E8E0F4] to-transparent" />
            </div>
          </motion.div>
        </main>
      </div>
    </MotionConfig>
  )
}
