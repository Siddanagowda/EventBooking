export function formatCurrency(amount: string | number): string {
  const numeric = typeof amount === 'number' ? amount : Number.parseFloat(amount)
  if (Number.isNaN(numeric)) {
    return '$0.00'
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(numeric)
}

export function formatEventDateTime(isoString: string): string {
  const parsed = new Date(isoString)
  if (Number.isNaN(parsed.getTime())) {
    return isoString
  }
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed)
}

export function isEventStarted(isoString: string, nowMs: number = Date.now()): boolean {
  const timeMs = new Date(isoString).getTime()
  return !Number.isNaN(timeMs) && timeMs <= nowMs
}

export function toDateTimeLocalInputValue(isoString: string): string {
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  const offsetMinutes = date.getTimezoneOffset()
  const local = new Date(date.getTime() - offsetMinutes * 60_000)
  return local.toISOString().slice(0, 16)
}
