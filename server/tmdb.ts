import { providers, type Movie, type Provider } from '../src/types.ts'

export class AppError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

type WatchProvider = { provider_id: number; provider_name: string }
export type TmdbMovie = {
  id: number
  title: string
  original_title: string
  release_date?: string
  overview?: string
  poster_path?: string | null
  runtime?: number
  popularity?: number
  vote_average?: number
  vote_count?: number
  genre_ids?: number[]
  genres?: { id: number; name: string }[]
  credits?: { cast?: { name: string }[]; crew?: { name: string; job: string }[] }
  keywords?: { keywords?: { id: number; name: string }[] }
  'watch/providers'?: { results?: { FR?: { link?: string; flatrate?: WatchProvider[]; rent?: WatchProvider[]; buy?: WatchProvider[] } } }
}

/** TMDB names of the subscription offers (flatrate) accepted for each platform. */
const offerNames: Record<Provider, string[]> = {
  Netflix: ['Netflix', 'Netflix Standard with Ads', 'Netflix basic with Ads'],
  'Prime Video': ['Amazon Prime Video', 'Amazon Prime Video with Ads'],
  'Disney+': ['Disney Plus'],
}

export const genres: Record<number, string> = {
  28: 'Action', 12: 'Aventure', 16: 'Animation', 35: 'Comédie', 80: 'Crime', 99: 'Documentaire',
  18: 'Drame', 10751: 'Familial', 14: 'Fantastique', 36: 'Histoire', 27: 'Horreur', 10402: 'Musique',
  9648: 'Mystère', 10749: 'Romance', 878: 'Science-fiction', 53: 'Thriller', 10752: 'Guerre', 37: 'Western',
}

const cache = new Map<string, { expires: number; data: unknown }>()

export async function tmdb<T>(path: string, params: Record<string, string> = {}, cacheable = true): Promise<T> {
  const token = process.env.TMDB_ACCESS_TOKEN
  if (!token) throw new AppError(503, 'Le catalogue TMDB n’est pas configuré sur le serveur (TMDB_ACCESS_TOKEN).')
  const url = new URL('/3' + path, 'https://api.themoviedb.org')
  url.search = new URLSearchParams({ language: 'fr-FR', ...params }).toString()
  const cached = cacheable ? cache.get(url.href) : undefined
  if (cached && cached.expires > Date.now()) return cached.data as T
  let response: Response
  try {
    response = await fetch(url, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    })
  } catch {
    throw new AppError(503, 'Le catalogue TMDB est temporairement inaccessible.')
  }
  if (response.status === 401) throw new AppError(503, 'TMDB refuse le jeton d’accès. Vérifie TMDB_ACCESS_TOKEN sur Netlify.')
  if (response.status === 429) throw new AppError(429, 'TMDB limite les demandes. Réessaie dans un instant.')
  if (!response.ok) throw new AppError(503, 'TMDB n’a pas pu répondre.')
  const data = await response.json() as T
  if (cacheable) {
    if (cache.size > 300) cache.clear()
    cache.set(url.href, { data, expires: Date.now() + 15 * 60_000 })
  }
  return data
}

export function year(movie: Pick<TmdbMovie, 'release_date'>) {
  return Number(movie.release_date?.slice(0, 4)) || 0
}

export function posterUrl(path?: string | null) {
  return path && /^\/[\w.-]+$/.test(path) ? 'https://image.tmdb.org/t/p/w342' + path : undefined
}

/** TMDB provider ids for each of Michel's platforms in France. */
export async function providerIds(): Promise<Map<number, Provider>> {
  const data = await tmdb<{ results: WatchProvider[] }>('/watch/providers/movie', { watch_region: 'FR' })
  const map = new Map<number, Provider>()
  for (const offer of data.results) {
    const platform = providers.find(name => offerNames[name].includes(offer.provider_name))
    if (platform) map.set(offer.provider_id, platform)
  }
  return map
}

/** Names of every streaming offer TMDB knows in France, with Michel's platforms under their short name. */
export async function providerNames(): Promise<Map<number, string>> {
  const data = await tmdb<{ results: WatchProvider[] }>('/watch/providers/movie', { watch_region: 'FR' })
  return new Map(data.results.map(offer => [offer.provider_id,
    providers.find(name => offerNames[name].includes(offer.provider_name)) ?? offer.provider_name]))
}

/** Where a film can be watched in France: included on Michel's platforms, in other subscriptions, or for rent or purchase. */
export function offersFor(movie: TmdbMovie, names: Map<number, string>, wanted: Provider[]) {
  const FR = movie['watch/providers']?.results?.FR
  const named = (offers: WatchProvider[] = []) =>
    [...new Set(offers.map(offer => names.get(offer.provider_id) || offer.provider_name).filter(Boolean))]
  const flatrate = named(FR?.flatrate)
  const bought = new Set([...named(FR?.rent), ...named(FR?.buy)])
  return {
    platforms: flatrate.filter((name): name is Provider => wanted.includes(name as Provider)),
    otherSubscriptions: flatrate.filter(name => !wanted.includes(name as Provider)).slice(0, 6),
    rentOrBuy: [...bought].slice(0, 6),
    link: FR?.link?.startsWith('https://www.themoviedb.org/') ? FR.link : undefined,
  }
}

export async function details(id: number, fresh = false) {
  return tmdb<TmdbMovie>('/movie/' + id, { append_to_response: 'credits,keywords,watch/providers' }, !fresh)
}

/** Platforms among `wanted` where the film is included in the subscription in France (no rental, no add-on channel). */
export function includedOn(movie: TmdbMovie, map: Map<number, Provider>, wanted: Provider[]): Provider[] {
  const offers = movie['watch/providers']?.results?.FR?.flatrate ?? []
  return [...new Set(offers.map(offer => map.get(offer.provider_id))
    .filter((name): name is Provider => !!name && wanted.includes(name)))]
}

export function toMovie(item: TmdbMovie, platforms: Provider[] = [], checked = false): Movie {
  return {
    id: item.id,
    title: item.title,
    originalTitle: item.original_title !== item.title ? item.original_title : undefined,
    year: year(item),
    minutes: item.runtime || undefined,
    genres: item.genres?.map(genre => genre.name) ?? (item.genre_ids ?? []).map(id => genres[id]).filter(Boolean),
    director: item.credits?.crew?.find(person => person.job === 'Director')?.name,
    cast: item.credits?.cast?.slice(0, 4).map(person => person.name) ?? [],
    synopsis: item.overview ?? '',
    poster: posterUrl(item.poster_path),
    platforms,
    checkedAt: checked ? new Date().toISOString() : undefined,
  }
}

export async function searchTitle(query: string, releaseYear?: number) {
  const params: Record<string, string> = { query, include_adult: 'false' }
  if (releaseYear) params.primary_release_year = String(releaseYear)
  let { results } = await tmdb<{ results: TmdbMovie[] }>('/search/movie', params)
  if (!results.length && releaseYear) {
    // Release years differ between countries: retry around the given year.
    ({ results } = await tmdb<{ results: TmdbMovie[] }>('/search/movie', { query, include_adult: 'false' }))
    results = results.filter(movie => Math.abs(year(movie) - releaseYear) <= 1).concat(results)
  }
  return results
}
