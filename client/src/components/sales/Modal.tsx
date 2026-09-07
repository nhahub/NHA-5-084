import type { ReactNode } from 'react'
import { AnimatePresence, animate, motion, useDragControls, useMotionValue } from 'framer-motion'
import { SHEET_CLS } from '@/constants/sales'

function DragSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const y = useMotionValue(0)
  const dragControls = useDragControls()
  return (
    <motion.div
      className={SHEET_CLS}
      style={{ y }}
      drag="y"
      dragListener={false}
      dragControls={dragControls}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.5 }}
      onDragEnd={(_, info) => {
        if (info.offset.y > 140 || info.velocity.y > 550) {
          animate(y, window.innerHeight, {
            type: 'tween',
            duration: 0.22,
            ease: 'easeIn',
          }).then(() => onClose())
        }
      }}
    >
      <div
        className="-mx-5 -mt-5 mb-2 flex w-[calc(100%+2.5rem)] touch-none cursor-grab select-none items-center justify-center pt-3 pb-4 active:cursor-grabbing lg:hidden"
        onPointerDown={(e) => dragControls.start(e)}
        aria-hidden
      >
        <span className="mx-auto mb-2 h-1.5 w-12 rounded-full bg-border" />
      </div>
      {children}
    </motion.div>
  )
}

export function Modal({
  open,
  onClose,
  children,
  size = 'md',
  dragToClose = false,
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  size?: 'md' | 'lg' | 'xl'
  dragToClose?: boolean
}) {
  const widthCls =
    size === 'xl' ? 'sm:max-w-5xl' : size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-md'
  return (
    <AnimatePresence>
      {open && (
        <div
          className="modal-root fixed inset-0 z-50 flex items-end justify-center sm:items-center"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            className="modal-backdrop absolute inset-0 bg-black/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            className={`relative z-10 w-full ${widthCls}`}
            initial={{ opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 36, scale: 0.98 }}
            transition={{ type: 'tween', duration: 0.2, ease: 'easeOut' }}
          >
            {dragToClose ? (
              <DragSheet onClose={onClose}>{children}</DragSheet>
            ) : (
              <div className={SHEET_CLS}>{children}</div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
