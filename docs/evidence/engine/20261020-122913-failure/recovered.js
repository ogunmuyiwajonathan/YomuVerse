new Promise((resolve) => {
  const t0 = Date.now()
  const tick = () => {
    const badge = document.querySelector('[data-testid="engine-status"]')
    const err = document.querySelector('[data-testid="engine-error-screen"]')
    const status = badge?.getAttribute('data-status') ?? null
    if (status === 'ready' && !err) {
      return resolve({ ok: true, badge: badge.textContent.trim(), errorScreen: false, ms: Date.now() - t0 })
    }
    if (Date.now() - t0 > 60000) {
      return resolve({ ok: false, status, errorScreen: Boolean(err), body: document.body.innerText.slice(0, 200), ms: Date.now() - t0 })
    }
    setTimeout(tick, 250)
  }
  tick()
})
