/**
 * On phones, tables are shown as one card per row (see styles.css). Each cell needs its
 * column's name to stay readable, so copy every header's text onto the cells below it.
 */
function label(root: ParentNode) {
  root.querySelectorAll<HTMLTableElement>('.table-wrap table').forEach((table) => {
    const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '')
    table.querySelectorAll('tbody tr').forEach((tr) => {
      ;[...tr.children].forEach((td, i) => {
        if (heads[i] !== undefined && td.getAttribute('data-label') !== heads[i]) td.setAttribute('data-label', heads[i])
      })
    })
  })
}

export function labelTablesForPhones() {
  let queued = false
  new MutationObserver(() => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; label(document) })
  }).observe(document.body, { childList: true, subtree: true })
}
