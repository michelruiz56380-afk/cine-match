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
  const liked = profile.movies?.filter(movie => ['loved', 'liked'].includes(profile.feedback[movie.id]?.rating ?? ''))
    .reverse() ?? []
  const notes = liked.map(movie => profile.filmNotes?.[movie.id]).filter(Boolean)
  const genreIds = [...new Set(liked.flatMap(movie => movie.genreIds ?? []))].slice(0, 5)
  return catalogRequest<Movie[]>('recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: request, platforms: profile.providers, tastes: [profile.tastes, ...(profile.conversationTastes?.likes ?? []), ...notes].join(' ').slice(0, 1000),
      examples: profile.conversationTastes?.titles.slice(-4) ?? [],
      avoids: profile.conversationTastes?.avoids.join(' ').slice(0, 500) ?? '', genreIds, strictAudio: profile.strictAudio,
      confirmedAudio: Object.fromEntries(Object.entries(profile.audio ?? {}).filter(([, values]) => values?.length).slice(-100)),
      excluded: [...new Set([...excluded, ...blocked])], queued: queued.slice(0, 100),
    }),
  })
}
