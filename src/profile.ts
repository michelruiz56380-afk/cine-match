import type { TasteSummary } from './taste-dialogue'

export const providers = ['Netflix', 'Prime Video', 'Disney+'] as const
export type Provider = (typeof providers)[number]
export type Movie = { id: number; title: string; year: number; minutes: number; genre: string; genreIds?: number[]; synopsis: string; provider?: Provider; platforms?: Provider[]; originalTitle?: string; poster?: string; director?: string; cast?: string[]; checkedAt?: string; reason?: string }
export type Feedback = {
  watched: 'unknown' | 'watched' | 'unwatched' | 'unsure'
  rating: 'unknown' | 'loved' | 'liked' | 'neutral' | 'disliked'
  intent: 'none' | 'queued' | 'rejected'
}
export type Profile = {
  version: 1
  providers: Provider[]
  strictAudio: boolean
  tastes: string
  feedback: Partial<Record<number, Feedback>>
  movies?: Movie[]
  conversationReady?: boolean
  conversationTastes?: TasteSummary
  filmNotes?: Partial<Record<number, string>>
  audio?: Partial<Record<number, Provider[]>>
}

export const isDemo = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('demo')
export const profileKey = isDemo ? 'cinematch:demo:profile' : 'cinematch:profile'
export const defaultFeedback: Feedback = { watched: 'unknown', rating: 'unknown', intent: 'none' }
export const defaultProfile: Profile = { version: 1, providers: [...providers], strictAudio: false, tastes: '', feedback: {} }

export function readProfile(storage: Pick<Storage, 'getItem'>): Profile {
  try {
    const saved = JSON.parse(storage.getItem(profileKey) ?? 'null')
    if (saved?.version === 1 && Array.isArray(saved.providers) &&
        typeof saved.strictAudio === 'boolean' && typeof saved.tastes === 'string' &&
        saved.feedback && typeof saved.feedback === 'object') return saved
  } catch {
    // Invalid or unavailable storage falls back to the initial profile.
  }
  return defaultProfile
}

export function setFeedback(profile: Profile, id: number, patch: Partial<Feedback>): Profile {
  return {
    ...profile,
    feedback: { ...profile.feedback, [id]: { ...defaultFeedback, ...profile.feedback[id], ...patch } },
  }
}

export function selectDemo(movies: Movie[], profile: Profile, request: string, excluded: number[]) {
  if (profile.strictAudio) return []
  const text = request.toLocaleLowerCase('fr')
  const duration = text.match(/(moins de|maximum|max)\s+(\d+)\s*(h|minutes?|min)\b/)
  const wordLimit = text.match(/moins de deux heures/)
  const max = duration ? Number(duration[2]) * (duration[3] === 'h' ? 60 : 1) - (duration[1] === 'moins de' ? 1 : 0)
    : wordLimit ? 119 : Infinity
  const genre = ['histoire vraie', 'aventure', 'polar'].find(value => text.includes(value))
  return movies
    .filter(movie => movie.provider !== undefined && profile.providers.includes(movie.provider) && movie.minutes <= max &&
      (!genre || movie.genre === genre) && !excluded.includes(movie.id) &&
      profile.feedback[movie.id]?.watched !== 'watched' && profile.feedback[movie.id]?.intent !== 'rejected')
    .map(movie => ({ movie, score: Number(profile.feedback[movie.id]?.intent === 'queued') * 2 +
      Number(profile.tastes.toLocaleLowerCase('fr').includes(movie.genre)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ movie }) => movie)
}
