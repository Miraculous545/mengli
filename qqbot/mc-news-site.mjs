// 皮肤站 mc-news 插件的公开新闻列表客户端。
const BASE = (process.env.SWUSTMC_BASE_URL || 'https://www.swustmc.com').replace(/\/+$/, '')

export async function getMcNews({ page = 1, size = 50 } = {}) {
  const params = new URLSearchParams({
    page: String(Math.max(1, Number(page) || 1)),
    size: String(Math.max(1, Math.min(100, Number(size) || 50))),
  })
  const response = await fetch(`${BASE}/api/plugins/mc-news/news?${params}`, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    signal: AbortSignal.timeout(20000),
  })
  let data = {}
  try {
    data = await response.json()
  } catch {
    data = {}
  }
  if (!response.ok || data?.ok === false) {
    const message = data?.error?.message || data?.message || `皮肤站 HTTP ${response.status}`
    throw new Error(`读取 MC 新闻失败：${message}`)
  }
  const payload = data?.data ?? data
  return {
    records: Array.isArray(payload?.records) ? payload.records : [],
    total: Number(payload?.total) || 0,
    pending: Number(payload?.pending) || 0,
  }
}
