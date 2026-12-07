// 合并公开服务器状态与梦璃插件返回的全量服务器（包含隐藏服）。
function number(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function addressOf(server) {
  const explicit = String(server?.address || '').trim()
  if (explicit) return explicit
  const host = String(server?.host || '').trim()
  const port = number(server?.port)
  if (!host) return ''
  return port > 0 ? `${host}:${port}` : host
}

export function mergeServerLists(publicServers = [], allServers = []) {
  const merged = new Map()
  for (const server of Array.isArray(publicServers) ? publicServers : []) {
    const id = String(server?.id || '').trim()
    if (!id) continue
    merged.set(id, {
      ...server,
      id,
      hidden: server.hidden === true,
    })
  }
  for (const server of Array.isArray(allServers) ? allServers : []) {
    const id = String(server?.id || '').trim()
    if (!id) continue
    const hidden = server.hidden === true || server.visible === false
    const existing = merged.get(id)
    if (existing) {
      existing.hidden = existing.hidden || hidden
      if (!existing.maxPlayers) existing.maxPlayers = number(server.maxPlayers)
      if (!existing.version) existing.version = String(server.version || '')
      if (!existing.loader) existing.loader = String(server.loader || '')
      if (!existing.address) existing.address = addressOf(server)
      if (!existing.host) existing.host = String(server.host || '').trim()
      if (!existing.port) existing.port = number(server.port) || 25565
      if (!existing.onlineCount) existing.onlineCount = number(server.onlineCount)
      if (existing.online == null) existing.online = Boolean(server.online)
      continue
    }
    const onlineCount = number(server.onlineCount)
    merged.set(id, {
      id,
      name: String(server.name || id),
      address: addressOf(server),
      host: String(server.host || '').trim(),
      port: number(server.port) || 25565,
      altHosts: Array.isArray(server.altHosts) ? server.altHosts.map(item => String(item || '').trim()).filter(Boolean) : [],
      online: server.online === true || onlineCount > 0,
      onlineCount,
      maxPlayers: number(server.maxPlayers),
      version: String(server.version || ''),
      loader: String(server.loader || ''),
      lastSeenAt: server.observedAt || server.receivedAt || server.lastSeenAt || null,
      pingedAt: server.pingedAt || null,
      hidden,
    })
  }
  return [...merged.values()].filter(server => server.hidden !== true)
}
