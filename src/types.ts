export const providers = ['Netflix', 'Prime Video', 'Disney+'] as const
export type Provider = (typeof providers)[number]

/** Michel's verdict on a film. Viewing, appreciation and intent stay independent. */
export type Watched = 'yes' | 'no' | 'unsure'
export type Rating = 'adore' | 'aime' | 'bof' | 'pas_aime'
export type Intent = 'want' | 'not_interested'

export type FilmEntry = {
  id: number
  title: string
  year: number
  poster?: string
  watched?: Watched
  rating?: Rating
  intent?: Intent
  updatedAt: string
}

export type Profile = {
  version: 2
  providers: Provider[]
  strictAudio: boolean
  summary: string
  likes: string[]
  avoids: string[]
  hypotheses: string[]
  films: Record<string, FilmEntry>
  audio: Record<string, Provider[]>
  seeded: boolean
  updatedAt: string
}

/** A film card as shown in the app. Every field comes from TMDB, never from the model. */
export type Movie = {
  id: number
  title: string
  originalTitle?: string
  year: number
  minutes?: number
  genres: string[]
  director?: string
  cast: string[]
  synopsis: string
  poster?: string
  platforms: Provider[]
  checkedAt?: string
  reason?: string
}

/** Full film sheet opened from a list: TMDB details plus every way to watch it in France. */
export type FilmSheet = Movie & { otherSubscriptions: string[]; rentOrBuy: string[]; link?: string }

export type Mode = 'taste' | 'tonight'

export type ChatItem =
  | { kind: 'text'; role: 'assistant' | 'user'; text: string }
  | { kind: 'films'; purpose: 'rate' | 'pick'; movies: Movie[] }

export type ConversationView = {
  id: string
  mode: Mode
  items: ChatItem[]
  pending: boolean
}

export type AppState = { profile: Profile; conversations: Partial<Record<Mode, ConversationView>>; agent: boolean }

/** Quick answers offered on a calibration card. */
export const verdicts = [
  { key: 'adore', label: 'J’adore', patch: { watched: 'yes', rating: 'adore' } },
  { key: 'aime', label: 'J’aime bien', patch: { watched: 'yes', rating: 'aime' } },
  { key: 'bof', label: 'Bof', patch: { watched: 'yes', rating: 'bof' } },
  { key: 'pas_aime', label: 'Pas aimé', patch: { watched: 'yes', rating: 'pas_aime' } },
  { key: 'want', label: 'Pas vu, envie', patch: { watched: 'no', intent: 'want' } },
  { key: 'not_interested', label: 'Pas tenté', patch: { intent: 'not_interested' } },
  { key: 'vu', label: 'Déjà vu', patch: { watched: 'yes' } },
  { key: 'unsure', label: 'Je ne sais plus', patch: { watched: 'unsure' } },
] as const satisfies readonly { key: string; label: string; patch: Partial<FilmEntry> }[]
export type VerdictKey = (typeof verdicts)[number]['key']

export function verdictOf(entry?: FilmEntry): VerdictKey | undefined {
  if (!entry) return
  if (entry.watched === 'yes' && entry.rating) return entry.rating
  if (entry.intent === 'want') return 'want'
  if (entry.intent === 'not_interested') return 'not_interested'
  if (entry.watched === 'yes') return 'vu'
  if (entry.watched === 'unsure') return 'unsure'
}

export const rateVerdicts = verdicts.slice(0, 6)

export function verdictLabel(key?: VerdictKey) {
  return verdicts.find(verdict => verdict.key === key)?.label
}
