import { motion, type Variants } from 'framer-motion'
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode } from 'react'

export const EASE_OUT = [0.25, 0.1, 0.25, 1] as const

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT } },
}

export const staggerContainer: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05 } },
}

export function FadeIn({
  children,
  className,
  style,
  delay = 0,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
  delay?: number
}) {
  return (
    <motion.div
      className={className}
      style={style}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE_OUT, delay }}
    >
      {children}
    </motion.div>
  )
}

export function Stagger({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      className={className}
      variants={staggerContainer}
      initial="hidden"
      animate="show"
      transition={{ delayChildren: delay }}
    >
      {children}
    </motion.div>
  )
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} variants={fadeUp}>
      {children}
    </motion.div>
  )
}

type TapRest = Omit<
  ComponentPropsWithoutRef<'button'>,
  | 'className'
  | 'onDrag'
  | 'onDragStart'
  | 'onDragEnd'
  | 'onDragEnter'
  | 'onDragExit'
  | 'onDragLeave'
  | 'onDragOver'
  | 'onDrop'
  | 'onAnimationStart'
  | 'onAnimationEnd'
  | 'onAnimationIteration'
>

export function Tap({
  children,
  className,
  scaleHover = 1.03,
  scaleTap = 0.96,
  ...rest
}: TapRest & {
  children: ReactNode
  className?: string
  scaleHover?: number
  scaleTap?: number
}) {
  return (
    <motion.button
      type="button"
      className={className}
      whileHover={{ scale: scaleHover }}
      whileTap={{ scale: scaleTap }}
      transition={{ duration: 0.12, ease: EASE_OUT }}
      {...rest}
    >
      {children}
    </motion.button>
  )
}
