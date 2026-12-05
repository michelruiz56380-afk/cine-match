import type { Movie, Profile } from './profile'

export async function catalogRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch('/api/' + path, { ...options, signal: AbortSignal.timeout(25000) })
  if (!response.ok) {
    if (response.status === 401 && path !== 'session') window.dispatchEvent(new Event('cinematch:session-expired'))
    const error = await response.json().catch(() => null)
    throw new Error(error?.message ?? 'Impossible de joindre le catalogue.')
  }
  return response.json()
}

export function recommendMovies(request: string, profile: Profile, excluded: number[]) {
  const feedback = Object.entries(profile.feedback)
  const blocked = feedback.filter(([, value]) => value?.watched === 'watched' || value?.intent === 'rejected')
    .map(([id]) => Number(id))
  const queued = feedback.filter(([, value]) => value?.intent === 'queued').map(([id]) => Number(id))
  return catalogRequest<Movie[]>('recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: request, platforms: profile.providers, tastes: profile.tastes, strictAudio: profile.strictAudio,
      confirmedAudio: Object.fromEntries(Object.entries(profile.audio ?? {}).filter(([, values]) => values?.length).slice(-100)),
      excluded: [...new Set([...excluded, ...blocked])], queued: queued.slice(0, 100),
    }),
  })
}
