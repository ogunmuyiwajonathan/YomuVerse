import { useEffect, useState } from 'react'
import { AppRoutes } from '@/app/AppRoutes'
import { ToastHost } from '@/components/Toast'

export default function App() {
  const [version, setVersion] = useState('0.0.0')

  // FR-ABOUT-01 reads the version from Electron, not package.json.
  useEffect(() => {
    let cancelled = false
    window.api
      .getVersion()
      .then((v) => {
        if (!cancelled) setVersion(v)
      })
      .catch(() => {
        // Outside Electron (e.g. a browser preview) the bridge is absent; the shell still renders.
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <>
      <AppRoutes version={version} />
      <ToastHost />
    </>
  )
}
