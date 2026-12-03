import { useSyncExternalStore } from 'react'
import type { CartLine } from './shop'

export interface CartState {
  lines: CartLine[]
  customerId?: string
  discountAmt: number
  usePct: boolean // تطبيق تخفيض الزبون
}

const KEY = 'mp_cart'
let state: CartState = (() => {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '') as CartState } catch { return { lines: [], discountAmt: 0, usePct: true } }
})()
const subs = new Set<() => void>()
function set(next: CartState) {
  state = next
  try { sessionStorage.setItem(KEY, JSON.stringify(state)) } catch { /* تجاهل */ }
  subs.forEach(f => f())
}

export const useCart = () => useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb) }, () => state)

export const cart = {
  get: () => state,
  add(variantId: string, price: number, qty = 1) {
    const i = state.lines.findIndex(l => l.variantId === variantId)
    const lines = [...state.lines]
    if (i >= 0) lines[i] = { ...lines[i], qty: lines[i].qty + qty }
    else lines.unshift({ variantId, qty, price })
    set({ ...state, lines })
  },
  setQty(variantId: string, qty: number) {
    set({ ...state, lines: qty <= 0 ? state.lines.filter(l => l.variantId !== variantId) : state.lines.map(l => (l.variantId === variantId ? { ...l, qty } : l)) })
  },
  setPrice(variantId: string, price: number) {
    set({ ...state, lines: state.lines.map(l => (l.variantId === variantId ? { ...l, price } : l)) })
  },
  remove(variantId: string) { set({ ...state, lines: state.lines.filter(l => l.variantId !== variantId) }) },
  setCustomer(customerId?: string) { set({ ...state, customerId, usePct: true }) },
  setDiscount(discountAmt: number) { set({ ...state, discountAmt: Math.max(0, discountAmt || 0) }) },
  setUsePct(usePct: boolean) { set({ ...state, usePct }) },
  load(s: Partial<CartState>) { set({ lines: [], discountAmt: 0, usePct: true, ...s }) },
  clear() { set({ lines: [], discountAmt: 0, usePct: true }) },
}
