(() => {
  const el = document.querySelector('[data-testid="engine-error-screen"]')
  const buttons = [...document.querySelectorAll('button')].map((b) => ({ label: b.textContent.trim(), disabled: b.disabled }))
  return {
    present: Boolean(el),
    role: el?.querySelector('[role="alert"]')?.getAttribute('role') ?? null,
    heading: document.querySelector('#engine-error-title')?.textContent ?? null,
    dataStatus: el?.getAttribute('data-status') ?? null,
    buttons,
    text: (el?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 700)
  }
})()
