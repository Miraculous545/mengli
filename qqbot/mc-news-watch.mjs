// MC 新闻监控：轮询皮肤站 mc-news 公开列表，发现新条目后推送到 QQ 群。
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getMcNews } from './mc-news-site.mjs'

const MAX_SEEN_IDS = 500
const MAX_SUMMARY = 1200

function readState(file) {
  try {
    if (!existsSync(file)) return { version: 1, initialized: false, seenIds: [] }
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (!data || typeof data !== 'object') return { version: 1, initialized: false, seenIds: [] }
    return {
      version: 1,
      initialized: data.initialized === true,
      seenIds: Array.isArray(data.seenIds) ? data.seenIds.map(String).filter(Boolean) : [],
      lastPublishedAt: Number(data.lastPublishedAt) || 0,
      updatedAt: data.updatedAt || null,
    }
  } catch {
    return { version: 1, initialized: false, seenIds: [] }
  }
}

function writeState(file, state) {
  try {
    writeFileSync(file, JSON.stringify(state, null, 2))
  } catch {
    // 状态写失败不影响下一轮
  }
}

function text(value, max = 0) {
  const clean = String(value == null ? '' : value).replace(/\r\n/g, '\n').trim()
  return max > 0 && clean.length > max ? `${clean.slice(0, max)}…` : clean
}

function newsDate(item) {
  if (item?.publishedAtLabel) return String(item.publishedAtLabel).trim()
  const millis = Number(item?.publishedAt) || Number(item?.discoveredAt)
  if (!millis) return ''
  try {
    return new Date(millis).toLocaleString('zh-CN', { hour12: false })
  } catch {
    return ''
  }
}

function markdownText(value) {
  return text(value).replace(/\\/g, '\\\\').replace(/[[\]]/g, '\\$&')
}

function markdownUrl(value) {
  return String(value || '').trim().replace(/\)/g, '%29').replace(/\s/g, '')
}

export function formatNewsMarkdown(item) {
  const title = markdownText(item?.title) || 'Minecraft 新闻'
  const source = text(item?.sourceName) || 'Minecraft 官网新闻'
  const category = text(item?.category)
  const date = newsDate(item)
  const meta = [source, category, date].filter(Boolean).join(' · ')
  const summary = text(item?.aiSummary || item?.summary, MAX_SUMMARY)
  const url = markdownUrl(item?.url)
  const lines = [`# ${title}`, '']
  if (meta) lines.push(`> ${markdownText(meta)}`, '')
  if (summary) lines.push(markdownText(summary), '')
  if (url) lines.push(`[点击查看原文](${url})`)
  return lines.join('\n').trim()
}

export function formatNewsText(item) {
  const title = text(item?.title) || 'Minecraft 新闻'
  const source = text(item?.sourceName) || 'Minecraft 官网新闻'
  const category = text(item?.category)
  const date = newsDate(item)
  const meta = [source, category, date].filter(Boolean).join(' · ')
  const summary = text(item?.aiSummary || item?.summary, MAX_SUMMARY)
  const url = text(item?.url)
  return [
    `【Minecraft 新闻】${title}`,
    meta,
    '',
    summary,
    '',
    url ? `原文：${url}` : '',
  ].filter((line, index, list) => line || (index > 0 && list[index - 1])).join('\n').trim()
}

export function newsKey(item) {
  return String(item?.id || item?.url || '').trim()
}

export function startMcNewsWatch({
  root,
  groups,
  intervalMs = 300000,
  maxPerPoll = 3,
  pushExisting = false,
  send,
  log,
}) {
  const groupList = [...new Set((groups || []).map(value => String(value || '').trim()).filter(Boolean))]
  if (!groupList.length) {
    log('新闻监控未启动：没有配置 QQBOT_MC_NEWS_GROUPS 或 QQBOT_MC_NOTIFY_GROUPS')
    return () => {}
  }
  if (typeof send !== 'function') throw new Error('新闻监控缺少 send')
  const stateFile = join(root, 'runtime', 'mc-news-watch-state.json')
  let state = readState(stateFile)
  let stopped = false
  let running = false
  let timer = null
  let lastErrorLogAt = 0
  const interval = Math.max(60000, Number(intervalMs) || 300000)
  const limit = Math.max(1, Math.min(10, Number(maxPerPoll) || 3))

  async function pushItem(item) {
    let sent = 0
    for (const groupId of groupList) {
      try {
        await send(groupId, item)
        sent += 1
      } catch (error) {
        log(`新闻推送失败 group=${groupId.slice(0, 8)}… ${String(error?.message || error).slice(0, 180)}`)
      }
    }
    if (sent) log(`新闻推送：${text(item?.title, 80)} -> ${sent}/${groupList.length} 群`)
    else log(`新闻推送失败：${text(item?.title, 80)} 未送达任何群`)
    return sent
  }

  async function poll() {
    if (stopped || running) return
    running = true
    let nextDelay = interval
    try {
      const data = await getMcNews({ page: 1, size: 50 })
      const records = (data.records || []).filter(item => item && newsKey(item))
      if (!state.initialized) {
        const seenIds = records.map(newsKey).filter(Boolean)
        state = {
          version: 1,
          initialized: true,
          seenIds: seenIds.slice(-MAX_SEEN_IDS),
          lastPublishedAt: Math.max(0, ...records.map(item => Number(item.publishedAt) || Number(item.discoveredAt) || 0)),
          updatedAt: new Date().toISOString(),
        }
        writeState(stateFile, state)
        log(`新闻监控已建立基线：${records.length} 条，不推送历史`)
        if (pushExisting && records.length) {
          const latest = [...records].sort((left, right) =>
            (Number(right.publishedAt) || Number(right.discoveredAt) || 0) - (Number(left.publishedAt) || Number(left.discoveredAt) || 0))
            .slice(0, limit)
          for (const item of latest) await pushItem(item)
        }
        return
      }

      const seen = new Set(state.seenIds || [])
      const fresh = records.filter(item => !seen.has(newsKey(item)))
      if (!fresh.length) return
      fresh.sort((left, right) =>
        (Number(left.publishedAt) || Number(left.discoveredAt) || 0)
        - (Number(right.publishedAt) || Number(right.discoveredAt) || 0))
      const selected = fresh.slice(0, limit)
      for (const item of fresh) seen.add(newsKey(item))
      for (const item of selected) await pushItem(item)
      state = {
        ...state,
        seenIds: [...seen].slice(-MAX_SEEN_IDS),
        lastPublishedAt: Math.max(Number(state.lastPublishedAt) || 0, ...records.map(item => Number(item.publishedAt) || Number(item.discoveredAt) || 0)),
        updatedAt: new Date().toISOString(),
      }
      writeState(stateFile, state)
      if (fresh.length > selected.length) {
        log(`新闻监控：本轮新增 ${fresh.length} 条，按上限只推送前 ${selected.length} 条`)
      }
    } catch (error) {
      nextDelay = Math.min(interval, 60000)
      const now = Date.now()
      if (now - lastErrorLogAt > 5 * 60 * 1000) {
        lastErrorLogAt = now
        log(`新闻监控轮询失败：${String(error?.message || error).slice(0, 200)}`)
      }
    } finally {
      running = false
      if (!stopped) timer = setTimeout(poll, nextDelay)
    }
  }

  timer = setTimeout(poll, 10000)
  log(`新闻监控已启动，每 ${Math.round(interval / 1000)} 秒检查一次，目标群 ${groupList.length} 个`)
  return () => {
    stopped = true
    if (timer) clearTimeout(timer)
    timer = null
  }
}
