const status = document.getElementById('status')

const show = (el, portal, connect) => chrome.runtime.sendMessage({ type: 'status', portal }).then((r) => {
  if (r?.error) {
    el.textContent = `Could not check: ${r.error}`
    return
  }
  el.className = `status ${r?.loggedIn ? 'ok' : 'no'}`
  el.textContent = r?.loggedIn
    ? `Logged in to ${PORTALS[portal].label}: press ${connect} in the ERP.`
    : `Not logged in to ${PORTALS[portal].label} in this browser yet.`
})

show(status, 'myntra', 'Connect Myntra')
show(document.getElementById('status-uniware'), 'uniware', 'Connect Uniware')
document.getElementById('open').addEventListener('click', () => chrome.tabs.create({ url: PORTALS.myntra.home }))
document.getElementById('open-uniware').addEventListener('click', () => chrome.tabs.create({ url: PORTALS.uniware.home }))
show(document.getElementById('status-nykaa'), 'nykaa', 'Connect Nykaa')
document.getElementById('open-nykaa').addEventListener('click', () => chrome.tabs.create({ url: PORTALS.nykaa.home }))
