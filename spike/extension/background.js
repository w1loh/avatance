const ENDPOINT = 'http://127.0.0.1:47610/ext/download'
const TOKEN = 'spike-ext'

function boothFileId(value) {
  let url
  try {
    url = new URL(value)
  }
  catch {
    return null
  }
  if (url.protocol !== 'https:' || url.hostname !== 'booth.pm') return null
  return url.pathname.match(/^\/downloadables\/(\d+)\/?$/)?.[1] ?? null
}

function badge(text, color, title) {
  chrome.action.setBadgeText({ text })
  chrome.action.setBadgeBackgroundColor({ color })
  chrome.action.setTitle({ title })
}

chrome.downloads.onChanged.addListener(async (delta) => {
  if (delta.state?.current !== 'complete') return
  const [item] = await chrome.downloads.search({ id: delta.id })
  const fileId = item && boothFileId(item.url)
  if (!fileId) return
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'authorization': `Bearer ${TOKEN}` },
      body: JSON.stringify({ fileId, path: item.filename }),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const { bytes } = await response.json()
    badge('OK', '#1a7f37', `受け渡し成功: ファイル ID ${fileId}（${bytes} バイト）`)
  }
  catch (error) {
    badge('NG', '#cf222e', `受け渡し失敗: ${error.message}`)
  }
})
