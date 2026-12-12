import Anthropic from '@anthropic-ai/sdk'
import { providers, verdicts, type ConversationView, type FilmSheet, type Mode, type Profile, type Provider } from '../src/types.ts'
import { clearSessionCookie, secureEquals, sessionCookie, validSession } from './session.ts'
import { AppError, details, offersFor, providerIds, providerNames, toMovie } from './tmdb.ts'
import { loadConversation, loadProfile, monthUsage, saveConversation, saveProfile, type Conversation, type KeyValue } from './store.ts'
import { addUserMessage, advance, agentConfigured, applyVerdict, costOf, monthlyCap, newConversation, type Client } from './agent.ts'
import { seedProfile } from './seed.ts'

function json(value: unknown, status = 200, headers?: Record<string, string>) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

async function body(request: Request, max = 4000): Promise<Record<string, unknown>> {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new AppError(415, 'La demande doit être envoyée en JSON.')
  const raw = await request.text()
  if (raw.length > max) throw new AppError(413, 'La demande est trop longue.')
  try {
    const value = JSON.parse(raw)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch { /* handled below */ }
  throw new AppError(400, 'Demande illisible.')
}

function view(conversation: Conversation | null): ConversationView | undefined {
  return conversation ? { id: conversation.id, mode: conversation.mode, items: conversation.items, pending: conversation.pending } : undefined
}

const modes: Mode[] = ['taste', 'tonight']
function isMode(value: unknown): value is Mode { return modes.includes(value as Mode) }
function int(value: unknown) {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) throw new AppError(400, 'Identifiant invalide.')
  return value as number
}
function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}
function list(value: unknown) {
  if (!Array.isArray(value)) return undefined
  return value.filter((item): item is string => typeof item === 'string' && !!item.trim()).map(item => item.trim().slice(0, 140)).slice(0, 20)
}

let allowance = { start: 0, count: 0 }

export type Deps = { store: KeyValue; client?: Client; requireAuth?: boolean }

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const { store, requireAuth = true } = deps
  const url = new URL(request.url)
  const route = url.pathname.replace(/^\/api\//, '')
  try {
    if (route === 'health' && request.method === 'GET') {
      // Says which server variables are present (never their values), to diagnose a deployment before signing in.
      const secret = process.env.CINEMATCH_ACCESS_SECRET ?? ''
      // A real but cheap TMDB call proves that the token is accepted.
      const catalog = process.env.TMDB_ACCESS_TOKEN
        ? await providerIds().then(map => map.size ? 'ok' : 'aucune plateforme trouvée', (error: Error) => error.message) : 'absent'
      return json({
        catalog,
        tmdb: !!process.env.TMDB_ACCESS_TOKEN, anthropic: agentConfigured(),
        password: secret.length >= 24 ? 'ok' : secret ? 'trop court' : 'absent',
      })
    }
    if (requireAuth) {
      const secret = process.env.CINEMATCH_ACCESS_SECRET
      if (!secret || secret.length < 24) throw new AppError(503, 'Le mot de passe d’accès (CINEMATCH_ACCESS_SECRET) doit être configuré sur Netlify.')
      const authenticated = validSession(request, secret)
      if (route === 'session') {
        if (request.method === 'GET') return json({ authenticated })
        if (request.headers.get('origin') !== url.origin) throw new AppError(403, 'Origine de connexion invalide.')
        if (request.method === 'DELETE') return json({ authenticated: false }, 200, { 'Set-Cookie': clearSessionCookie() })
        if (request.method !== 'POST') return json({ message: 'Méthode indisponible.' }, 405)
        const input = await body(request, 2000)
        if (typeof input.password !== 'string' || typeof input.remember !== 'boolean') throw new AppError(400, 'Demande de connexion invalide.')
        if (!secureEquals(input.password, secret)) throw new AppError(401, 'Mot de passe incorrect.')
        return json({ authenticated: true }, 200, { 'Set-Cookie': sessionCookie(secret, input.remember) })
      }
      if (!authenticated) return json({ message: 'Connecte-toi pour continuer.' }, 401)
      if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) throw new AppError(403, 'Origine invalide.')
    } else if (route === 'session') {
      return json({ authenticated: true })
    }

    const now = Date.now()
    if (now - allowance.start >= 60_000) allowance = { start: now, count: 0 }
    if (++allowance.count > 90) return json({ message: 'Trop de demandes. Réessaie dans un instant.' }, 429, { 'Retry-After': '60' })

    if (route === 'state' && request.method === 'GET') {
      const profile = await loadProfile(store)
      let missing: string[] = []
      if (!profile.seeded && process.env.TMDB_ACCESS_TOKEN) {
        missing = await seedProfile(profile)
        await saveProfile(store, profile)
      }
      const [taste, tonight, usage] = await Promise.all([loadConversation(store, 'taste'), loadConversation(store, 'tonight'), monthUsage(store)])
      return json({
        profile, conversations: { taste: view(taste), tonight: view(tonight) }, agent: agentConfigured(),
        catalog: !!process.env.TMDB_ACCESS_TOKEN, usage: { spent: Math.round(costOf(usage) * 100) / 100, cap: monthlyCap() }, missing,
      })
    }

    const sheet = route.match(/^film\/(\d{1,9})$/)
    if (sheet && request.method === 'GET') {
      const [profile, movie, names] = await Promise.all([loadProfile(store), details(Number(sheet[1])), providerNames()])
      const { platforms, ...offers } = offersFor(movie, names, profile.providers)
      const film: FilmSheet = { ...toMovie(movie, platforms, true), ...offers }
      return json(film)
    }

    if (request.method !== 'POST') return json({ message: 'Route introuvable.' }, 404)
    const input = await body(request)

    if (route === 'films') {
      const id = int(input.id)
      const verdict = input.verdict === null ? null : verdicts.find(value => value.key === input.verdict)?.key
      if (verdict === undefined) throw new AppError(400, 'Avis invalide.')
      const profile = await loadProfile(store)
      const current = profile.films[id]
      applyVerdict(profile, {
        id, title: text(input.title, 200) || current?.title || '#' + id, year: Number.isSafeInteger(input.year) ? input.year as number : current?.year ?? 0,
        poster: typeof input.poster === 'string' && input.poster.startsWith('https://image.tmdb.org/') ? input.poster : current?.poster,
      }, verdict)
      await saveProfile(store, profile)
      return json({ profile })
    }

    if (route === 'settings') {
      const profile = await loadProfile(store)
      if (Array.isArray(input.providers)) {
        if (input.providers.some(value => !providers.includes(value as Provider))) throw new AppError(400, 'Plateforme inconnue.')
        profile.providers = [...new Set(input.providers as Provider[])]
      }
      if (typeof input.strictAudio === 'boolean') profile.strictAudio = input.strictAudio
      if (typeof input.summary === 'string') profile.summary = text(input.summary, 900)
      profile.likes = list(input.likes) ?? profile.likes
      profile.avoids = list(input.avoids) ?? profile.avoids
      profile.hypotheses = list(input.hypotheses) ?? profile.hypotheses
      if (input.audio && typeof input.audio === 'object') {
        const audio = input.audio as { id?: unknown; platform?: unknown; confirmed?: unknown }
        const id = int(audio.id)
        if (!providers.includes(audio.platform as Provider)) throw new AppError(400, 'Plateforme inconnue.')
        const current = new Set(profile.audio[id] ?? [])
        if (audio.confirmed) current.add(audio.platform as Provider)
        else current.delete(audio.platform as Provider)
        profile.audio[id] = [...current]
      }
      await saveProfile(store, profile)
      return json({ profile })
    }

    if (route === 'reset') {
      if (input.what === 'profile') {
        await store.delete('profile')
        await Promise.all(modes.map(mode => store.delete('conversation:' + mode)))
        return json({ ok: true })
      }
      if (isMode(input.mode)) { await store.delete('conversation:' + input.mode); return json({ ok: true }) }
      throw new AppError(400, 'Réinitialisation invalide.')
    }

    if (route === 'agent') {
      if (!isMode(input.mode)) throw new AppError(400, 'Mode invalide.')
      if (!agentConfigured() || !deps.client) throw new AppError(503, 'Claude n’est pas encore branché : ajoute ANTHROPIC_API_KEY dans les variables d’environnement Netlify.')
      const profile = await loadProfile(store)
      let conversation = await loadConversation(store, input.mode)
      const message = text(input.text, 1500)
      if (input.action === 'start' || !conversation) {
        conversation = newConversation(profile, input.mode)
        addUserMessage(conversation, input.mode === 'taste'
          ? (Object.keys(profile.films).length > 5
            ? '[Michel ouvre l’étalonnage. Salue-le en une phrase et lance une série de films qui teste une hypothèse de son profil.]'
            : '[Michel ouvre l’étalonnage pour la première fois. Présente le principe en une phrase et lance une première série variée.]')
          : (message || '[Michel ouvre la séance du soir sans demande précise. Demande-lui en une phrase son envie du moment.]'),
        input.mode === 'tonight' && !!message)
      } else if (input.action === 'message') {
        if (!message) throw new AppError(400, 'Message vide.')
        if (conversation.pending) throw new AppError(409, 'CinéMatch n’a pas fini de répondre. Patiente un instant.')
        addUserMessage(conversation, message)
      } else if (input.action !== 'continue') {
        throw new AppError(400, 'Action invalide.')
      }
      await saveConversation(store, conversation)
      const { retry } = await advance(store, conversation, profile, deps.client)
      return json({ conversation: view(conversation), profile, retry })
    }

    return json({ message: 'Route introuvable.' }, 404)
  } catch (error) {
    if (error instanceof AppError) return json({ message: error.message }, error.status)
    console.error(error)
    return json({ message: 'Impossible de traiter la demande pour le moment.' }, 500)
  }
}

export function defaultClient(): Client | undefined {
  return process.env.ANTHROPIC_API_KEY ? new Anthropic() : undefined
}

export type { Profile }
