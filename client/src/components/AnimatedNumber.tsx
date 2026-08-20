import { useEffect, useRef, useState } from 'react'
import { animate } from 'framer-motion'

// عداد متحرك: يعدّ الرقم من قيمته السابقة إلى الجديدة بسلاسة عند كل تغيير.
export function AnimatedNumber({
  value,
  format,
  duration = 0.6,
}: {
  value: number
  format: (n: number) => string
  duration?: number
}) {
  const [display, setDisplay] = useState(value)
  const currentRef = useRef(value)

  useEffect(() => {
    const from = currentRef.current
    if (from === value) return
    currentRef.current = value
    const controls = animate(from, value, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => setDisplay(v),
    })
    return () => controls.stop()
  }, [value, duration])

  return <>{format(display)}</>
}
