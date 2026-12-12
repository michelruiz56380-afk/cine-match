import type { AppState, ConversationView, FilmSheet, Mode, Profile, VerdictKey } from './types'

export async function request<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  }).catch(() => { throw new Error('Connexion impossible. Vérifie ton réseau.') })
  if (!response.ok) {
    if (response.status === 401 && path !== 'session') window.dispatchEvent(new Event('cinematch:session-expired'))
    const error = await response.json().catch(() => null)
    throw new Error(error?.message ?? 'La demande a échoué.')
  }
  return response.json()
}

export type ServerState = AppState & { catalog: boolean; usage: { spent: number; cap: number }; missing: string[] }

export const loadState = () => request<ServerState>('state')

export const setVerdict = (film: { id: number; title: string; year: number; poster?: string }, verdict: VerdictKey | null) =>
  request<{ profile: Profile }>('films', { body: { ...film, verdict } })

export const loadFilm = (id: number) => request<FilmSheet>('film/' + id)

export const updateSettings = (patch: Record<string, unknown>) => request<{ profile: Profile }>('settings', { body: patch })

export const resetConversation = (mode: Mode) => request('reset', { body: { mode } })
export const resetProfile = () => request('reset', { body: { what: 'profile' } })

/** Sends a turn to the agent and keeps calling while the server says the turn is still running. */
export async function talk(mode: Mode, action: 'start' | 'message', text: string | undefined,
  onUpdate: (conversation: ConversationView, profile: Profile) => void) {
  let result = await request<{ conversation: ConversationView; profile: Profile; retry: boolean }>('agent', { body: { mode, action, text } })
  onUpdate(result.conversation, result.profile)
  for (let attempt = 0; (result.conversation.pending || result.retry) && attempt < 12; attempt++) {
    result = await request('agent', { body: { mode, action: 'continue' } })
    onUpdate(result.conversation, result.profile)
  }
  if (result.conversation.pending) throw new Error('CinéMatch met trop de temps à répondre. Réessaie.')
}
