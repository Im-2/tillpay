import { Redis } from '@upstash/redis'

/**
 * The small slice of Redis that Till Pay uses. Kept narrow so the in-memory
 * implementation used by tests has the same semantics as Upstash.
 */
export interface Kv {
  get<T>(key: string): Promise<T | null>
  /** Returns true when the value was written (false when `nx` and the key existed). */
  set(key: string, value: unknown, opts?: { ex?: number; nx?: boolean }): Promise<boolean>
  /** Atomically reads and deletes. */
  getdel<T>(key: string): Promise<T | null>
  del(key: string): Promise<void>
  incr(key: string): Promise<number>
  incrbyfloat(key: string, by: number): Promise<number>
  expire(key: string, seconds: number): Promise<void>
  lpush(key: string, value: unknown): Promise<void>
  lrange<T>(key: string, start: number, stop: number): Promise<T[]>
  sadd(key: string, member: string): Promise<void>
  srem(key: string, member: string): Promise<void>
  smembers(key: string): Promise<string[]>
}

export function createUpstashKv(): Kv {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) {
    throw new Error('Redis is not configured (KV_REST_API_URL / KV_REST_API_TOKEN).')
  }
  const redis = new Redis({ url, token })
  return {
    get: (key) => redis.get(key),
    async set(key, value, opts) {
      const res =
        opts?.nx && opts.ex
          ? await redis.set(key, value, { nx: true, ex: opts.ex })
          : opts?.nx
            ? await redis.set(key, value, { nx: true })
            : opts?.ex
              ? await redis.set(key, value, { ex: opts.ex })
              : await redis.set(key, value)
      return res === 'OK'
    },
    getdel: (key) => redis.getdel(key),
    async del(key) {
      await redis.del(key)
    },
    incr: (key) => redis.incr(key),
    incrbyfloat: (key, by) => redis.incrbyfloat(key, by),
    async expire(key, seconds) {
      await redis.expire(key, seconds)
    },
    async lpush(key, value) {
      await redis.lpush(key, value)
    },
    lrange: (key, start, stop) => redis.lrange(key, start, stop),
    async sadd(key, member) {
      await redis.sadd(key, member)
    },
    async srem(key, member) {
      await redis.srem(key, member)
    },
    smembers: (key) => redis.smembers(key),
  }
}

/** In-memory Kv with Redis semantics, for tests and local scripts. */
export function createMemoryKv(now: () => number = Date.now): Kv {
  const data = new Map<string, { value: unknown; expiresAt: number | null }>()
  const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))

  function live(key: string) {
    const entry = data.get(key)
    if (!entry) return undefined
    if (entry.expiresAt !== null && entry.expiresAt <= now()) {
      data.delete(key)
      return undefined
    }
    return entry
  }

  return {
    async get(key) {
      const e = live(key)
      return e ? clone(e.value as never) : null
    },
    async set(key, value, opts) {
      if (opts?.nx && live(key)) return false
      data.set(key, { value: clone(value), expiresAt: opts?.ex ? now() + opts.ex * 1000 : null })
      return true
    },
    async getdel(key) {
      const e = live(key)
      data.delete(key)
      return e ? clone(e.value as never) : null
    },
    async del(key) {
      data.delete(key)
    },
    async incr(key) {
      const e = live(key)
      const next = Number(e?.value ?? 0) + 1
      data.set(key, { value: next, expiresAt: e?.expiresAt ?? null })
      return next
    },
    async incrbyfloat(key, by) {
      const e = live(key)
      const next = Number(e?.value ?? 0) + by
      data.set(key, { value: next, expiresAt: e?.expiresAt ?? null })
      return next
    },
    async expire(key, seconds) {
      const e = live(key)
      if (e) e.expiresAt = now() + seconds * 1000
    },
    async lpush(key, value) {
      const e = live(key)
      const list = (e?.value as unknown[]) ?? []
      list.unshift(clone(value))
      data.set(key, { value: list, expiresAt: e?.expiresAt ?? null })
    },
    async lrange(key, start, stop) {
      const list = (live(key)?.value as unknown[]) ?? []
      const end = stop < 0 ? list.length + stop + 1 : stop + 1
      return clone(list.slice(start, end)) as never
    },
    async sadd(key, member) {
      const e = live(key)
      const set = new Set((e?.value as string[]) ?? [])
      set.add(member)
      data.set(key, { value: [...set], expiresAt: e?.expiresAt ?? null })
    },
    async srem(key, member) {
      const e = live(key)
      if (!e) return
      e.value = (e.value as string[]).filter((m) => m !== member)
    },
    async smembers(key) {
      return clone((live(key)?.value as string[]) ?? [])
    },
  }
}
