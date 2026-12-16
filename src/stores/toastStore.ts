import { defineStore } from 'pinia'
import { ref } from 'vue'

export type ToastKind = 'success' | 'error' | 'info' | 'warning'

export interface ToastMessage {
  id: number
  kind: ToastKind
  text: string
}

export interface ConfirmOptions {
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

let nextToastId = 1

export const useToastStore = defineStore('toast', () => {
  const toasts = ref<ToastMessage[]>([])
  const confirmState = ref<{
    open: boolean
    options: ConfirmOptions
    resolve: ((confirmed: boolean) => void) | null
  }>({
    open: false,
    options: { title: '', message: '' },
    resolve: null
  })

  function push(text: string, kind: ToastKind = 'info', durationMs = 3400): void {
    const id = nextToastId++
    toasts.value.push({ id, kind, text })
    if (durationMs > 0) {
      setTimeout(() => remove(id), durationMs)
    }
  }

  function remove(id: number): void {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  function success(text: string): void {
    push(text, 'success')
  }

  function error(text: string): void {
    push(text, 'error', 4800)
  }

  function info(text: string): void {
    push(text, 'info')
  }

  function warning(text: string): void {
    push(text, 'warning', 4200)
  }

  function confirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => {
      confirmState.value = {
        open: true,
        options,
        resolve
      }
    })
  }

  function resolveConfirm(accepted: boolean): void {
    const resolver = confirmState.value.resolve
    confirmState.value.open = false
    confirmState.value.resolve = null
    resolver?.(accepted)
  }

  return {
    toasts,
    confirmState,
    push,
    remove,
    success,
    error,
    info,
    warning,
    confirm,
    resolveConfirm
  }
})
