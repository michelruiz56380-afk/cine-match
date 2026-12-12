import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addUserMessage, advance, newConversation, profileContext, runTool, type Client } from './agent.ts'
import { emptyProfile, loadConversation, loadProfile, memoryStore, saveProfile, type KeyValue } from './store.ts'
import { handle } from './api.ts'
import { seedProfile, initialFilms } from './seed.ts'

const providersList = { results: [
  { provider_id: 8, provider_name: 'Netflix' },
  { provider_id: 119, provider_name: 'Amazon Prime Video' },
  { provider_id: 10, provider_name: 'Amazon Video' },
  { provider_id: 337, provider_name: 'Disney Plus' },
] }
const film = (id: number, title: string, release: string, flatrate: number[] = [], rent: number[] = []) => ({
  id, title, original_title: title, release_date: release, overview: 'Synopsis ' + title, poster_path: `/p${id}.jpg`, runtime: 120,
  genres: [{ id: 80, name: 'Crime' }], genre_ids: [80], vote_average: 7.9, vote_count: 900, popularity: 12,
  credits: { cast: [{ name: 'Acteur' }], crew: [{ name: 'Réalisatrice', job: 'Director' }] },
  keywords: { keywords: [{ id: 1, name: 'mafia' }] },
  'watch/providers': { results: { FR: {
    flatrate: flatrate.map(provider_id => ({ provider_id, provider_name: '' })),
    rent: rent.map(provider_id => ({ provider_id, provider_name: '' })),
  } } },
})
const catalog: Record<number, ReturnType<typeof film>> = {
  949: film(949, 'Heat', '1995-11-17', [8]),
  500: film(500, 'Reservoir Dogs', '1992-09-02', [], [10]),
  769: film(769, 'Les Affranchis', '1990-09-12', [119]),
}

let calls: URL[] = []
beforeEach(() => {
  calls = []
  vi.stubEnv('TMDB_ACCESS_TOKEN', 'token')
  vi.stubEnv('ANTHROPIC_API_KEY', 'key')
  vi.stubGlobal('fetch', vi.fn(async (input: URL) => {
    const url = new URL(input)
    calls.push(url)
    const path = url.pathname.replace('/3', '')
    if (path === '/watch/providers/movie') return Response.json(providersList)
    if (path === '/discover/movie') return Response.json({ results: Object.values(catalog) })
    if (path === '/search/movie') {
      const query = url.searchParams.get('query')!
      return Response.json({ results: Object.values(catalog).filter(movie => movie.title === query) })
    }
    const match = path.match(/^\/movie\/(\d+)$/)
    if (match && catalog[Number(match[1])]) return Response.json(catalog[Number(match[1])])
    return new Response('{}', { status: 404 })
  }))
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

type Block = Record<string, unknown>
function fakeClient(responses: Block[][]) {
  const requests: { messages: unknown[] }[] = []
  const client = { beta: { messages: { create: vi.fn(async (params: { messages: unknown[] }) => {
    requests.push(structuredClone(params))
    const content = responses.shift()
    if (!content) throw new Error('no scripted response')
    return { content, stop_reason: content.some(block => block.type === 'tool_use') ? 'tool_use' : 'end_turn',
      usage: { input_tokens: 1000, output_tokens: 100 } }
  }) } } }
  return { client: client as unknown as Client, requests, create: client.beta.messages.create }
}
const tool = (id: string, name: string, input: Block) => ({ type: 'tool_use', id, name, input })

async function setup(store: KeyValue) {
  const profile = emptyProfile()
  profile.films[769] = { id: 769, title: 'Les Affranchis', year: 1990, watched: 'yes', rating: 'adore', updatedAt: '2026-01-01' }
  await saveProfile(store, profile)
  return profile
}

describe('séance du soir', () => {
  it('ne montre que les films inclus dans un abonnement et termine le tour', async () => {
    const store = memoryStore()
    const profile = await setup(store)
    const { client, create } = fakeClient([
      [tool('a', 'discover_movies', { genres: [80], sort: 'hidden_gems', available_only: true })],
      [tool('b', 'recommend_films', { message: 'Deux polars pour toi.', picks: [{ id: 949, reason: 'Duel tendu, comme tu aimes.' }, { id: 500, reason: 'Culte.' }] })],
    ])
    const conversation = newConversation(profile, 'tonight')
    addUserMessage(conversation, 'Un grand polar')
    await advance(store, conversation, profile, client)
    expect(create).toHaveBeenCalledTimes(2)
    expect(conversation.pending).toBe(false)
    const cards = conversation.items.find(item => item.kind === 'films')
    expect(cards && cards.kind === 'films' && cards.movies.map(movie => [movie.title, movie.platforms])).toEqual([['Heat', ['Netflix']]])
    expect(conversation.shown).toEqual([949])
    // Seen films never reach the model as candidates.
    const discover = conversation.messages[2].content as { content: string }[]
    expect(discover[0].content).not.toContain('Les Affranchis')
    expect(discover[0].content).toContain('Heat')
    expect((await loadConversation(store, 'tonight'))?.items).toHaveLength(3)
  })

  it('refuse un film déjà montré et laisse le modèle chercher autre chose', async () => {
    const profile = emptyProfile()
    const conversation = newConversation(profile, 'tonight')
    conversation.shown.push(949)
    const result = await runTool('recommend_films', { message: 'x', picks: [{ id: 949, reason: 'r' }] }, { profile, conversation, profileChanged: false })
    expect(result.isError).toBe(true)
    expect(result.content).toContain('déjà montré')
  })

  it('applique le filtre audio strict', async () => {
    const profile = emptyProfile()
    profile.strictAudio = true
    const conversation = newConversation(profile, 'tonight')
    const ctx = { profile, conversation, profileChanged: false }
    expect((await runTool('recommend_films', { message: 'x', picks: [{ id: 949, reason: 'r' }] }, ctx)).isError).toBe(true)
    profile.audio[949] = ['Netflix']
    expect((await runTool('recommend_films', { message: 'x', picks: [{ id: 949, reason: 'r' }] }, ctx)).terminal).toBe(true)
  })
})

describe('étalonnage', () => {
  it('affiche des films à noter, attend Michel, puis reprend avec un historique valide', async () => {
    const store = memoryStore()
    const profile = await setup(store)
    const { client, requests } = fakeClient([
      [tool('a', 'show_films_to_rate', { message: 'Testons les polars des années 90.', ids: [949, 500] })],
      [tool('b', 'save_profile', { summary: 'Aime les polars tendus.', likes: ['polars tendus'] }),
        tool('c', 'record_films', { films: [{ id: 500, verdict: 'pas_aime' }] })],
      [{ type: 'text', text: 'Noté ! On continue ?' }],
    ])
    const conversation = newConversation(profile, 'taste')
    addUserMessage(conversation, '[ouverture]', false)
    await advance(store, conversation, profile, client)
    expect(requests).toHaveLength(1)
    expect(conversation.pending).toBe(false)
    expect(conversation.items.map(item => item.kind)).toEqual(['text', 'films'])

    addUserMessage(conversation, 'Mes avis — Heat (1995) : J’adore')
    await advance(store, conversation, profile, client)
    expect(requests).toHaveLength(3)
    const roles = (requests[1].messages as { role: string }[]).map(message => message.role)
    expect(roles).toEqual(['user', 'assistant', 'user', 'user'])
    const saved = await loadProfile(store)
    expect(saved.summary).toBe('Aime les polars tendus.')
    expect(saved.films[500]).toMatchObject({ watched: 'yes', rating: 'pas_aime', title: 'Reservoir Dogs' })
    expect(conversation.items.at(-1)).toEqual({ kind: 'text', role: 'assistant', text: 'Noté ! On continue ?' })
  })

  it('rend la main avant la limite de temps de Netlify', async () => {
    const store = memoryStore()
    const profile = emptyProfile()
    const { client, create } = fakeClient([])
    const conversation = newConversation(profile, 'taste')
    addUserMessage(conversation, 'bonjour')
    await advance(store, conversation, profile, client, 1000)
    expect(create).not.toHaveBeenCalled()
    expect(conversation.pending).toBe(true)
  })

  it('bloque les appels au-delà du plafond mensuel', async () => {
    const store = memoryStore()
    vi.stubEnv('CINEMATCH_MONTHLY_BUDGET', '1')
    await store.set('usage:' + new Date().toISOString().slice(0, 7), { input: 0, output: 200_000 })
    const profile = emptyProfile()
    const { client } = fakeClient([])
    const conversation = newConversation(profile, 'taste')
    addUserMessage(conversation, 'bonjour')
    await expect(advance(store, conversation, profile, client)).rejects.toThrow('plafond')
  })
})

describe('profil', () => {
  it('donne au modèle les films classés par avis', () => {
    const profile = emptyProfile()
    profile.films[769] = { id: 769, title: 'Les Affranchis', year: 1990, watched: 'yes', rating: 'adore', updatedAt: '2026-01-01' }
    profile.films[1] = { id: 1, title: 'Maestro', year: 2023, watched: 'no', intent: 'want', updatedAt: '2026-01-01' }
    const text = profileContext(profile, 'tonight')
    expect(text).toContain('Adorés : Les Affranchis (1990) #769')
    expect(text).toContain('À voir : Maestro (2023) #1')
    expect(text).toContain('SÉANCE DU SOIR')
  })

  it('importe la liste de départ sans écraser un avis existant', async () => {
    const profile = emptyProfile()
    profile.films[949] = { id: 949, title: 'Heat', year: 1995, watched: 'yes', rating: 'bof', updatedAt: 'x' }
    const missing = await seedProfile(profile)
    expect(profile.films[769]).toMatchObject({ rating: 'adore' })
    expect(missing.length).toBe(initialFilms.length - 1)
    expect(profile.seeded).toBe(true)
  })

  it('enregistre un avis par l’API et le retrouve depuis un autre appareil', async () => {
    const store = memoryStore()
    await saveProfile(store, { ...emptyProfile(), seeded: true })
    const post = (path: string, body: unknown) => handle(new Request('https://x.test/api/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }), { store, requireAuth: false })
    expect((await post('films', { id: 949, title: 'Heat', year: 1995, verdict: 'want' })).status).toBe(200)
    expect((await post('films', { id: 949, verdict: 'nimporte' })).status).toBe(400)
    const state = await (await handle(new Request('https://x.test/api/state'), { store, requireAuth: false })).json()
    expect(state.profile.films[949]).toMatchObject({ intent: 'want', watched: 'no' })
  })
})

describe('film sheet', () => {
  const get = (store: KeyValue, path: string) => handle(new Request('https://x.test/api/' + path), { store, requireAuth: false })

  it('returns the details and where to watch the film in France', async () => {
    const store = memoryStore()
    const heat = await (await get(store, 'film/949')).json()
    expect(heat).toMatchObject({ id: 949, title: 'Heat', synopsis: 'Synopsis Heat', director: 'Réalisatrice', platforms: ['Netflix'], otherSubscriptions: [], rentOrBuy: [] })
    expect(heat.checkedAt).toBeTruthy()

    const dogs = await (await get(store, 'film/500')).json()
    expect(dogs).toMatchObject({ platforms: [], otherSubscriptions: [], rentOrBuy: ['Amazon Video'] })
  })

  it('lists a platform Michel does not subscribe to as another subscription', async () => {
    const store = memoryStore()
    const profile = await loadProfile(store)
    profile.providers = ['Netflix']
    await saveProfile(store, profile)
    const film = await (await get(store, 'film/769')).json()
    expect(film).toMatchObject({ platforms: [], otherSubscriptions: ['Prime Video'] })
  })
})
