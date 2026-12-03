export function shortId(id: string, len = 6): string {
  return (id || '').slice(0, len)
}

export function formatRelativeTime(ts: number): string {
  if (!ts) return ''
  const diff = Date.now() - ts
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour

  if (diff < minute) return '刚刚'
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`

  const d = new Date(ts)
  const mm = `${d.getMonth() + 1}`.padStart(2, '0')
  const dd = `${d.getDate()}`.padStart(2, '0')
  return `${mm}-${dd}`
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  const fixed = value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)
  return `${fixed} ${units[index]}`
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds || 0))
  const mm = `${Math.floor(total / 60)}`.padStart(2, '0')
  const ss = `${total % 60}`.padStart(2, '0')
  return `${mm}:${ss}`
}
