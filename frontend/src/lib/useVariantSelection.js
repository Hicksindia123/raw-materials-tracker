import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router'

/**
 * The chosen variant: from ?variant= in the URL, else the last one this person used on this
 * screen (remembered per screen in localStorage). The caller falls back to the first product
 * when the remembered variant no longer exists.
 */
export function useVariantSelection(storageKey) {
  const [params, setParams] = useSearchParams()
  const [stored, setStored] = useState(() => {
    try {
      return localStorage.getItem(storageKey)
    } catch {
      return null
    }
  })

  const setVariant = useCallback(
    (variant) => {
      try {
        localStorage.setItem(storageKey, variant)
      } catch {
        // storage unavailable: selection just isn't remembered
      }
      setStored(variant)
      setParams({ variant }, { replace: true })
    },
    [storageKey, setParams],
  )

  return [params.get('variant') || stored, setVariant]
}
