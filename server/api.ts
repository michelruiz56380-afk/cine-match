import { timingSafeEqual } from 'node:crypto'
import { CatalogError, movieDetails, recommendations, searchMovies } from './catalog.ts'
import { providers, type Provider } from '../src/profile.ts'

const windowMs = 60_000
let allowance = { start: 0, count: 0 }

function json(value: unknown, status = 200, headers?: Record<string, string>) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

function secureEquals(input: string, expected: string) {
  const given = Buffer.from(input)
  const wanted = Buffer.from(expected)
  return given.length === wanted.length && timingSafeEqual(given, wanted)
}

function cleanIds(value: unknown, max: number) {
  if (!Array.isArray(value) || value.length > max || value.some(id => !Number.isSafeInteger(id) || id <= 0))
    throw new CatalogError(400, 'Identifiants de films invalides.')
  return value as number[]
}

export async function catalogApi(request: Request, requireAuth = true): Promise<Response> {
  const url = new URL(request.url)
  try {
    if (requireAuth) {
      const secret = process.env.CINEMATCH_ACCESS_SECRET
      if (!secret || secret.length < 24) throw new CatalogError(503, 'L’accès privé doit être configuré sur le serveur.')
      const expected = 'Basic ' + Buffer.from('cinematch:' + secret).toString('base64')
      if (!secureEquals(request.headers.get('authorization') ?? '', expected)) {
        return json({ message: 'Identifiants requis.' }, 401, { 'WWW-Authenticate': 'Basic realm="CineMatch", charset="UTF-8"' })
      }
    }
    const now = Date.now()
    if (now - allowance.start >= windowMs) allowance = { start: now, count: 0 }
    allowance.count++
    if (allowance.count > 30) return json({ message: 'Trop de demandes. Réessayez dans un instant.' }, 429, { 'Retry-After': '60' })

    if (request.method === 'GET' && url.pathname === '/api/movies/search') {
      const query = url.searchParams.get('q')?.trim() ?? ''
      if (query.length < 2 || query.length > 120) throw new CatalogError(400, 'Saisis entre 2 et 120 caractères.')
      return json(await searchMovies(query))
    }
    const details = url.pathname.match(/^\/api\/movies\/([1-9]\d{0,8})$/)
    if (request.method === 'GET' && details) return json(await movieDetails(Number(details[1])))
    if (request.method === 'POST' && url.pathname === '/api/recommend') {
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
        throw new CatalogError(415, 'La demande doit être envoyée en JSON.')
      }
      const raw = await request.text()
      if (raw.length > 12000) throw new CatalogError(413, 'La demande est trop longue.')
      let input
      try { input = JSON.parse(raw) } catch { throw new CatalogError(400, 'Demande illisible.') }
      if (typeof input?.message !== 'string' || !input.message.trim() || input.message.length > 500 ||
          typeof input.tastes !== 'string' || input.tastes.length > 1000 || typeof input.strictAudio !== 'boolean' ||
          !Array.isArray(input.platforms) || input.platforms.length > providers.length ||
          input.platforms.some((value: Provider) => !providers.includes(value))) {
        throw new CatalogError(400, 'Demande ou préférences invalides.')
      }
      const audio = input.confirmedAudio ?? {}
      if (typeof audio !== 'object' || Array.isArray(audio) || Object.entries(audio).length > 100 ||
          Object.entries(audio).some(([id, selected]) => !/^[1-9]\d{0,8}$/.test(id) ||
            !Array.isArray(selected) || selected.length > providers.length || selected.some(value => !providers.includes(value)))) {
        throw new CatalogError(400, 'Confirmations audio invalides.')
      }
      return json(await recommendations({
        message: input.message,
        tastes: input.tastes,
        strictAudio: input.strictAudio,
        confirmedAudio: audio,
        platforms: [...new Set<Provider>(input.platforms)],
        excluded: cleanIds(input.excluded, 1000),
        queued: cleanIds(input.queued, 100),
      }))
    }
    return json({ message: 'Route introuvable.' }, 404)
  } catch (error) {
    if (error instanceof CatalogError) return json({ message: error.message }, error.status)
    return json({ message: 'Impossible de traiter la demande pour le moment.' }, 500)
  }
}
