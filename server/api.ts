import { tasteAgent, tasteAgentAvailable } from './taste-agent.ts'
import { isTasteTurn } from '../src/taste-dialogue.ts'
import { clearSessionCookie, secureEquals, sessionCookie, validSession } from './session.ts'
import { CatalogError, movieDetails, recommendations, searchMovies } from './catalog.ts'
import { providers, type Provider } from '../src/profile.ts'

const windowMs = 60_000
let allowance = { start: 0, count: 0 }

function json(value: unknown, status = 200, headers?: Record<string, string>) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

function cleanIds(value: unknown, max: number) {
  if (!Array.isArray(value) || value.length > max || value.some(id => !Number.isSafeInteger(id) || id <= 0))
    throw new CatalogError(400, 'Identifiants de films invalides.')
  return value as number[]
}

export async function catalogApi(request: Request, requireAuth = true): Promise<Response> {
  const url = new URL(request.url)
  try {
    const sessionRoute = url.pathname === '/api/session'
    if (sessionRoute && !requireAuth) return json({ authenticated: true })
    if (requireAuth) {
      const secret = process.env.CINEMATCH_ACCESS_SECRET
      if (!secret || secret.length < 24) throw new CatalogError(503, 'L’accès au catalogue doit être configuré sur Netlify.')
      const authenticated = validSession(request, secret)
      if (sessionRoute) {
        if (request.method === 'GET') return json({ authenticated })
        if (request.headers.get('origin') !== url.origin)
          throw new CatalogError(403, 'Origine de connexion invalide.')
        if (request.method === 'DELETE') {
          return json({ authenticated: false }, 200, { 'Set-Cookie': clearSessionCookie() })
        }
        if (request.method === 'POST') {
          if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
            throw new CatalogError(415, 'La demande doit être envoyée en JSON.')
          const raw = await request.text()
          if (raw.length > 2000) throw new CatalogError(413, 'La demande est trop longue.')
          let input
          try { input = JSON.parse(raw) } catch { throw new CatalogError(400, 'Demande illisible.') }
          if (typeof input?.password !== 'string' || typeof input.remember !== 'boolean')
            throw new CatalogError(400, 'Demande de connexion invalide.')
          if (!secureEquals(input.password, secret)) throw new CatalogError(401, 'Mot de passe incorrect.')
          return json({ authenticated: true }, 200, { 'Set-Cookie': sessionCookie(secret, input.remember) })
        }
        return json({ message: 'Méthode indisponible.' }, 405)
      }
      const expected = 'Basic ' + Buffer.from('cinematch:' + secret).toString('base64')
      if (!authenticated && !secureEquals(request.headers.get('authorization') ?? '', expected)) {
        return json({ message: 'Connecte-toi pour accéder au catalogue.' }, 401)
      }
    }
    const now = Date.now()
    if (now - allowance.start >= windowMs) allowance = { start: now, count: 0 }
    allowance.count++
    if (allowance.count > 30) return json({ message: 'Trop de demandes. Réessayez dans un instant.' }, 429, { 'Retry-After': '60' })

    if (url.pathname === '/api/tastes') {
      if (request.method === 'GET') return json({ available: tasteAgentAvailable() })
      if (request.method !== 'POST') return json({ message: 'Méthode indisponible.' }, 405)
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
        throw new CatalogError(415, 'La demande doit être envoyée en JSON.')
      const raw = await request.text()
      if (raw.length > 11000) throw new CatalogError(413, 'La conversation est trop longue.')
      let input
      try { input = JSON.parse(raw) } catch { throw new CatalogError(400, 'Demande illisible.') }
      if (!isTasteTurn({ profile: input?.profile, reply: 'Validation' }) ||
          !Array.isArray(input.history) || !input.history.length || input.history.length > 6 ||
          input.history.some((item: unknown) => !item || typeof item !== 'object' ||
            !('speaker' in item) || !['assistant', 'you'].includes(String(item.speaker)) ||
            !('text' in item) || typeof item.text !== 'string' || !item.text.trim() || item.text.length > 1100)) {
        throw new CatalogError(400, 'Conversation ou profil invalide.')
      }
      return json(await tasteAgent(input.profile, input.history))
    }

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
          typeof input.tastes !== 'string' || input.tastes.length > 1000 ||
          (input.avoids !== undefined && (typeof input.avoids !== 'string' || input.avoids.length > 500)) || typeof input.strictAudio !== 'boolean' ||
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
      const examples = input.examples ?? []
      if (!Array.isArray(examples) || examples.length > 4 ||
          examples.some(title => typeof title !== 'string' || !title.trim() || title.length > 90))
        throw new CatalogError(400, 'Exemples de films invalides.')
      return json(await recommendations({
        message: input.message,
        tastes: input.tastes,
        avoids: input.avoids ?? '',
        examples,
        genreIds: cleanIds(input.genreIds ?? [], 5),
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
