import { AnimatePresence, motion } from 'framer-motion'
import { useToasts, type ToastTone } from '@/store/toasts'

const TONE_CLASS: Record<ToastTone, string> = {
  info: 'border-border',
  success: 'border-success',
  error: 'border-danger'
}

export function ToastHost() {
  const toasts = useToasts((s) => s.toasts)
  const dismiss = useToasts((s) => s.dismiss)

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-80 flex-col gap-2"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.32, 0.72, 0, 1] }}
            data-testid="toast"
            className={`card pointer-events-auto border-l-4 p-3 shadow-xl ${TONE_CLASS[t.tone]}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{t.title}</p>
                {t.description ? (
                  <p className="mt-0.5 text-xs text-text-muted">{t.description}</p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {t.action ? (
                  <button
                    type="button"
                    onClick={() => {
                      t.action?.run()
                      dismiss(t.id)
                    }}
                    className="hit-target cursor-pointer rounded-md px-2 text-xs font-semibold text-accent transition-colors hover:bg-hover-tint"
                  >
                    {t.action.label}
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismiss(t.id)}
                  className="hit-target -mr-1 cursor-pointer rounded-md px-2 text-text-subtle transition-colors hover:text-text"
                >
                  ✕
                </button>
              </div>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
