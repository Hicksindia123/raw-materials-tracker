import { createContext, useContext } from 'react'

/** toast.success(message), toast.error(message), toast.show(message, {type, duration}) */
export const ToastContext = createContext(null)

export function useToast() {
  const value = useContext(ToastContext)
  if (!value) throw new Error('useToast must be used inside <ToastProvider>')
  return value
}
