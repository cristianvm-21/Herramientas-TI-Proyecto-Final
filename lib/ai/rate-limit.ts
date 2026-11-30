// Presupuesto por proceso: no requiere crear servicios externos ni tablas.
export class AssistantLimiter {
  private entries = new Map<
    string,
    { count: number; until: number; busy: boolean }
  >()
  private global = { count: 0, until: 0, active: 0 }

  acquire(identity: string, now = Date.now()): (() => void) | null {
    for (const [key, value] of this.entries) {
      if (value.until <= now && !value.busy) this.entries.delete(key)
    }
    if (this.global.until <= now) {
      this.global.count = 0
      this.global.until = now + 60000
    }
    const entry = this.entries.get(identity) ?? {
      count: 0,
      until: now + 60000,
      busy: false,
    }
    if (
      entry.busy ||
      entry.count >= 8 ||
      this.global.count >= 30 ||
      this.global.active >= 4 ||
      this.entries.size >= 5000
    )
      return null
    entry.count++
    entry.busy = true
    this.entries.set(identity, entry)
    this.global.count++
    this.global.active++
    let released = false
    return () => {
      if (released) return
      released = true
      entry.busy = false
      this.global.active--
    }
  }
}

export const assistantLimiter = new AssistantLimiter()
