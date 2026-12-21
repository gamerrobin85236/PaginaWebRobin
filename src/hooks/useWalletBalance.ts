import { useEffect, useState } from 'react'
import { fetchWallet } from '../lib/walletApi'
import { useAuth } from './useAuth'

/** Saldo del cliente (cashback + recargas) solo si inició sesión; null mientras carga o si no tiene sesión. */
export function useWalletBalance(active: boolean): number | null {
  const { isAuthenticated } = useAuth()
  const [balance, setBalance] = useState<number | null>(null)
  useEffect(() => {
    if (!active || !isAuthenticated) {
      setBalance(null)
      return
    }
    let off = false
    fetchWallet().then((r) => {
      if (!off) setBalance('balance' in r ? r.balance : null)
    })
    return () => {
      off = true
    }
  }, [active, isAuthenticated])
  return balance
}
