import { providers, type Movie, type Provider } from '../src/profile.ts'

type TmdbMovie = {
  id: number
  title: string
  original_title: string
  release_date?: string
  overview?: string
  poster_path?: string
  runtime?: number
  genres?: { id: number; name: string }[]
  genre_ids?: number[]
  credits?: { cast?: { name: string }[]; crew?: { name: string; job: string }[] }
  'watch/providers'?: { results?: { FR?: { flatrate?: WatchProvider[] } } }
}
type WatchProvider = { provider_id: number; provider_name: string }
const names: Record<Provider, string[]> = {
  Netflix: ['Netflix', 'Netflix Standard with Ads'],
  'Prime Video': ['Amazon Prime Video', 'Amazon Prime Video with Ads'],
  'Disney+': ['Disney Plus'],
}
const cache = new Map<string, { expires: number; data: unknown }>()

export class CatalogError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

async function tmdb<T>(path: string, params: Record<string, string> = {}, cacheable = false): Promise<T> {
  const token = process.env.TMDB_ACCESS_TOKEN
  if (!token) throw new CatalogError(503, 'Le catalogue TMDB doit être configuré sur le serveur.')
  const url = new URL('/3' + path, 'https://api.themoviedb.org')
  url.search = new URLSearchParams({ language: 'fr-FR', ...params }).toString()
  const key = url.href
  const cached = cacheable ? cache.get(key) : undefined
  if (cached && cached.expires > Date.now()) return cached.data as T
  let response: Response
  try {
    response = await fetch(url, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    })
  } catch {
    throw new CatalogError(503, 'Le catalogue TMDB est temporairement inaccessible.')
  }
  if (response.status === 429) throw new CatalogError(429, 'TMDB limite les demandes. Réessayez dans un instant.')
  if (!response.ok) throw new CatalogError(503, 'La réponse TMDB ne permet pas de vérifier les films.')
  const data = await response.json() as T
  if (cacheable) {
    if (cache.size >= 128) cache.clear()
    cache.set(key, { data, expires: Date.now() + 15 * 60 * 1000 })
  }
  return data
}

function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

const genreRules = [
  { pattern: /\b(polars?|crimes?|mafieux|mafia)\b/, id: '80,53', label: 'Polar' },
  { pattern: /\b(aventure|aventures)\b/, id: '12', label: 'Aventure' },
  { pattern: /\b(comedies?|drole|rire)\b/, id: '35', label: 'Comédie' },
  { pattern: /\b(science-fiction|science fiction|sf)\b/, id: '878', label: 'Science-fiction' },
  { pattern: /\b(horreur|films? d.horreur)\b/, id: '27', label: 'Horreur' },
  { pattern: /\b(action)\b/, id: '28', label: 'Action' },
  { pattern: /\b(drames?|emouvant)\b/, id: '18', label: 'Drame' },
  { pattern: /\b(thrillers?|suspense)\b/, id: '53', label: 'Thriller' },
  { pattern: /\b(documentaires?)\b/, id: '99', label: 'Documentaire' },
]

export function parseRequest(message: string) {
  const text = normalize(message).replace('deux heures', '2 h').replace('une heure', '1 h')
  const duration = text.match(/(moins de|maximum|max|au plus)\s+(\d+)\s*(heures?|h|minutes?|min)(?:\s*(\d{1,2}))?\b/)
  const minutes = duration ? Number(duration[2]) * (duration[3].startsWith('h') ? 60 : 1)
    + (duration[3].startsWith('h') ? Number(duration[4] ?? 0) : 0) - Number(duration[1] === 'moins de') : undefined
  return {
    minutes,
    genre: genreRules.find(rule => rule.pattern.test(text)),
    trueStory: /\b(histoire vraie|faits reels|biopic)\b/.test(text),
  }
}

function toMovie(item: TmdbMovie, available: Provider[] = []): Movie {
  return {
    id: item.id, title: item.title, originalTitle: item.original_title,
    year: Number(item.release_date?.slice(0, 4)) || 0,
    minutes: item.runtime ?? 0, genre: item.genres?.map(value => value.name).join(', ') ?? '',
    synopsis: item.overview ?? '', platforms: available, genreIds: item.genres?.map(value => value.id),
    poster: item.poster_path?.match(/^\/[a-zA-Z0-9._-]+$/) ? 'https://image.tmdb.org/t/p/w342' + item.poster_path : undefined,
    director: item.credits?.crew?.find(person => person.job === 'Director')?.name,
    cast: item.credits?.cast?.slice(0, 4).map(person => person.name),
    checkedAt: available.length ? new Date().toISOString() : undefined,
  }
}

async function providerMap() {
  const data = await tmdb<{ results: WatchProvider[] }>('/watch/providers/movie', { watch_region: 'FR' }, true)
  const map = new Map<number, Provider>()
  for (const offer of data.results) {
    const platform = providers.find(provider => names[provider].includes(offer.provider_name))
    if (platform) map.set(offer.provider_id, platform)
  }
  return map
}

export async function searchMovies(query: string) {
  const { results } = await tmdb<{ results: TmdbMovie[] }>('/search/movie', { query, include_adult: 'false' }, true)
  return results.slice(0, 8).map(item => toMovie(item))
}

export async function movieDetails(id: number) {
  return toMovie(await tmdb<TmdbMovie>('/movie/' + id, { append_to_response: 'credits' }, true))
}

async function exampleGenres(titles: string[]) {
  const resolved = await Promise.all(titles.map(async title => {
    const { results } = await tmdb<{ results: TmdbMovie[] }>('/search/movie', { query: title, include_adult: 'false' }, true)
    const exact = results.filter(movie => [movie.title, movie.original_title].some(name => normalize(name ?? '') === normalize(title)))
    return exact.length === 1 ? exact[0].genre_ids ?? [] : []
  }))
  return [...new Set(resolved.flat())].slice(0, 5)
}

export async function recommendations(input: {
  message: string; platforms: Provider[]; excluded: number[]; queued: number[]; strictAudio: boolean; tastes: string; avoids: string; examples: string[]; genreIds: number[]; confirmedAudio: Record<number, Provider[]>
}) {
  if (!input.platforms.length || (input.strictAudio && !Object.keys(input.confirmedAudio).length)) return []
  const constraints = parseRequest(input.message)
  const mentionedGenres = genreRules.filter(rule => rule.pattern.test(normalize(input.tastes)))
    .flatMap(rule => rule.id.split(',')).map(Number)
  const exampleIds = !constraints.genre && !mentionedGenres.length && !input.genreIds.length
    ? await exampleGenres(input.examples) : []
  const affinityGenres = [...new Set([...mentionedGenres, ...input.genreIds, ...exampleIds])].slice(0, 8).join('|')
  const avoidedGenres = constraints.genre ? [] : genreRules
    .filter(rule => rule.pattern.test(normalize(input.avoids))).flatMap(rule => rule.id.split(',')).map(Number)
  const map = await providerMap()
  const selectedIds = [...map].filter(([, name]) => input.platforms.includes(name)).map(([id]) => id)
  if (!selectedIds.length) throw new CatalogError(503, 'Les plateformes choisies ne sont pas disponibles chez TMDB.')
  const filter = {
    watch_region: 'FR', with_watch_monetization_types: 'flatrate', include_adult: 'false',
    ...(constraints.genre && { with_genres: constraints.genre.id }),
    ...(avoidedGenres.length > 0 && { without_genres: avoidedGenres.join(',') }),
    ...(constraints.trueStory && { with_keywords: '9672' }),
    ...(constraints.minutes !== undefined && { 'with_runtime.lte': String(constraints.minutes) }),
  }
  const groups = await Promise.all(input.platforms.map(platform => {
    const ids = selectedIds.filter(id => map.get(id) === platform)
    if (!ids.length) return Promise.resolve({ results: [] })
    return tmdb<{ results: TmdbMovie[] }>('/discover/movie', {
      ...filter, with_watch_providers: ids.join('|'), sort_by: 'popularity.desc',
      ...(!constraints.genre && affinityGenres && { with_genres: affinityGenres }),
    }, true)
  }))
  const confirmedIds = Object.keys(input.confirmedAudio).map(Number)
  const ids = [...new Set([
    ...(input.strictAudio ? confirmedIds : []),
    ...input.queued.slice(0, 4),
    ...groups.flatMap(group => group.results.slice(0, 8).map(movie => movie.id)),
  ])]
    .filter(id => !input.strictAudio || confirmedIds.includes(id))
    .filter(id => !input.excluded.includes(id))
  const results: Movie[] = []
  for (let index = 0; index < ids.length && results.length < 3; index += 4) {
    const batch = await Promise.all(ids.slice(index, index + 4).map(async id => {
      const queued = input.queued.includes(id)
      const discovered = groups.some(group => group.results.some(movie => movie.id === id))
      if (!discovered && (constraints.genre || constraints.trueStory)) return
      const item = await tmdb<TmdbMovie>('/movie/' + id, { append_to_response: 'credits,watch/providers' })
      if (item.genres?.some(genre => avoidedGenres.includes(genre.id))) return
      if (constraints.minutes !== undefined && (!item.runtime || item.runtime > constraints.minutes)) return
      const available = [...new Set((item['watch/providers']?.results?.FR?.flatrate ?? [])
        .map(offer => map.get(offer.provider_id))
        .filter((name): name is Provider => name !== undefined && input.platforms.includes(name) &&
          (!input.strictAudio || input.confirmedAudio[id]?.includes(name))))]
      if (!available.length) return
      const movie = toMovie(item, available)
      movie.reason = queued ? 'Film dans ta liste À voir.' : constraints.trueStory
        ? 'Repéré par TMDB dans les films inspirés de faits réels.'
        : constraints.genre ? 'Correspond à ta demande de genre.' : affinityGenres && discovered ? 'Correspond à un genre que tu apprécies.' : 'Disponible sur une de tes plateformes.'
      return movie
    }))
    for (const item of batch) if (item && results.length < 3) results.push(item)
  }
  return results
}
