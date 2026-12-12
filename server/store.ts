import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import type { ChatItem, Mode, Profile } from '../src/types.ts'
import { providers } from '../src/types.ts'

/** Minimal key/value interface: Netlify Blobs in production, memory in tests and local dev. */
export interface KeyValue {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
}

export function memoryStore(): KeyValue {
  const data = new Map<string, string>()
  return {
    async get(key) { const value = data.get(key); return value === undefined ? null : JSON.parse(value) },
    async set(key, value) { data.set(key, JSON.stringify(value)) },
    async delete(key) { data.delete(key) },
  }
}

export type Conversation = {
  id: string
  mode: Mode
  /** Profile snapshot frozen at the start so the prompt prefix stays cacheable. */
  context: string
  messages: BetaMessageParam[]
  items: ChatItem[]
  shown: number[]
  pending: boolean
  usage: { input: number; output: number }
  updatedAt: string
}

export function emptyProfile(): Profile {
  return {
    version: 2, providers: [...providers], strictAudio: false, summary: '', likes: [], avoids: [], hypotheses: [],
    films: {}, audio: {}, seeded: false, updatedAt: new Date().toISOString(),
  }
}

export async function loadProfile(store: KeyValue): Promise<Profile> {
  const saved = await store.get('profile') as Profile | null
  return saved?.version === 2 ? saved : emptyProfile()
}

export async function saveProfile(store: KeyValue, profile: Profile) {
  profile.updatedAt = new Date().toISOString()
  await store.set('profile', profile)
}

export async function loadConversation(store: KeyValue, mode: Mode) {
  return await store.get('conversation:' + mode) as Conversation | null
}

export async function saveConversation(store: KeyValue, conversation: Conversation) {
  conversation.updatedAt = new Date().toISOString()
  await store.set('conversation:' + conversation.mode, conversation)
}

/** Monthly token counter used for the spending cap. */
export async function addUsage(store: KeyValue, input: number, output: number) {
  const key = 'usage:' + new Date().toISOString().slice(0, 7)
  const current = (await store.get(key) as { input: number; output: number } | null) ?? { input: 0, output: 0 }
  const next = { input: current.input + input, output: current.output + output }
  await store.set(key, next)
  return next
}

export async function monthUsage(store: KeyValue) {
  return (await store.get('usage:' + new Date().toISOString().slice(0, 7)) as { input: number; output: number } | null) ?? { input: 0, output: 0 }
}
