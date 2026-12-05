import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Bookmark, Clapperboard, History, House, Send, UserRound } from 'lucide-react'
import '@fontsource/manrope/400.css'
import '@fontsource/manrope/700.css'
import './style.css'
import { demoMovies } from './demo'
import { catalogRequest, recommendMovies } from './catalog'
import { CatalogAccess } from './access'
import { Conversation } from './conversation'
import { Microphone } from './microphone'
import { speakFrench } from './voice'
import { defaultFeedback, defaultProfile, isDemo, profileKey, providers, readProfile, selectDemo, setFeedback, type Feedback, type Movie } from './profile'

const sections = [
  { title: 'Ce soir', icon: House },
  { title: 'À voir', icon: Bookmark },
  { title: 'Films vus', icon: History },
  { title: 'Mes goûts', icon: UserRound },
] as const
const suggestions = ['Une histoire vraie', 'Une grande aventure', 'Un polar prenant', 'Me laisser surprendre']

function App() {
  const [profile, updateProfile] = useState(() => readProfile(localStorage))
  const [storageError, setStorageError] = useState(false)
  const [section, setSection] = useState(0)
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  const [learning, setLearning] = useState(!profile.conversationReady)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [session, setSession] = useState<{ request: string; results: Movie[]; excluded: number[] } | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(profileKey, JSON.stringify(profile))
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }, [profile])

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'La demande a échoué.')
    } finally {
      setBusy(false)
    }
  }

  function recommend(request: string, excluded: number[] = [], oral = false) {
    const cleanRequest = request.trim()
    if (!cleanRequest || busy) return
    void run(async () => {
      const results = isDemo ? selectDemo(demoMovies, profile, cleanRequest, excluded)
        : await recommendMovies(cleanRequest, profile, excluded)
      setSession({ request: cleanRequest, results, excluded: [...excluded, ...results.map(movie => movie.id)] })
      setInput('')
      if (oral) speakFrench(results.length ? 'Pour ce soir, je te propose ' + results.map(movie => movie.title).join(', ') + '.'
        : 'Je n’ai pas trouvé de proposition vérifiable. Essaie une envie un peu plus large.')
    })
  }

  function feedback(movie: Movie, patch: Partial<Feedback>) {
    updateProfile(current => {
      const next = setFeedback(current, movie.id, patch)
      const previous = current.movies?.find(item => item.id === movie.id)
      return { ...next, movies: [
        ...(current.movies ?? []).filter(item => item.id !== movie.id),
        previous?.checkedAt && !movie.checkedAt ? previous : movie,
      ] }
    })
  }

  function platformSettings() {
    return <fieldset><legend>Mes plateformes</legend><div className="controls">
      {providers.map(provider => <button key={provider} aria-pressed={profile.providers.includes(provider)}
        onClick={() => updateProfile(current => ({
          ...current,
          providers: current.providers.includes(provider)
            ? current.providers.filter(value => value !== provider)
            : [...current.providers, provider],
        }))}>{provider}</button>)}
    </div></fieldset>
  }

  function card(movie: Movie, showActions = false) {
    const state = profile.feedback[movie.id] ?? defaultFeedback
    return <article className="movie" key={movie.id}>
      {movie.poster ? <img className="poster" src={movie.poster} alt="" loading="lazy"
        onError={event => { event.currentTarget.hidden = true }} /> : <div className="poster" aria-hidden="true"><Clapperboard /></div>}
      <div>
        <h3>{movie.title}</h3>
        {movie.originalTitle && movie.originalTitle !== movie.title && <p>Titre original · {movie.originalTitle}</p>}
        <p>{[movie.year, movie.minutes ? movie.minutes + ' min' : '', movie.genre].filter(Boolean).join(' · ')}</p>
        {movie.director && <p>Réalisation · {movie.director}</p>}
        {!!movie.cast?.length && <p>Avec {movie.cast.join(', ')}</p>}
        <p>{movie.synopsis || 'Synopsis en français indisponible.'}</p>
        {movie.reason && <p>{movie.reason}</p>}
        {isDemo && <p>Offre fictive · {movie.provider}</p>}
        {!!movie.platforms?.length && <p>Inclus en France · {movie.platforms.join(', ')}<br />
          Vérifié le {new Date(movie.checkedAt!).toLocaleDateString('fr-FR')} · Données TMDB / JustWatch</p>}
        {movie.platforms?.length ? movie.platforms.map(platform => {
          const confirmed = profile.audio?.[movie.id]?.includes(platform) ?? false
          return <label className="check" key={platform}>
            <input type="checkbox" checked={confirmed} onChange={event => {
              const checked = event.target.checked
              updateProfile(current => {
                const marked = current.audio?.[movie.id] ?? []
                return { ...current, audio: { ...current.audio, [movie.id]: checked ? [...marked, platform] : marked.filter(value => value !== platform) } }
              })
            }} />
            {platform} · {confirmed ? 'Audio français confirmé par toi' : 'Audio français à vérifier'}
          </label>
        }) : <p>Audio français à vérifier</p>}
        {showActions && <div className="controls">
          <button aria-pressed={state.intent === 'queued'} onClick={() => feedback(movie, { intent: state.intent === 'queued' ? 'none' : 'queued' })}>À voir</button>
          <button aria-pressed={state.watched === 'watched'} onClick={() => feedback(movie, { watched: state.watched === 'watched' ? 'unknown' : 'watched' })}>Déjà vu</button>
          <button aria-pressed={state.intent === 'rejected'} onClick={() => feedback(movie, { intent: state.intent === 'rejected' ? 'none' : 'rejected' })}>Pas intéressé</button>
          <button aria-pressed={state.watched === 'unsure'} onClick={() => feedback(movie, { watched: state.watched === 'unsure' ? 'unknown' : 'unsure' })}>Je ne sais plus</button>
        </div>}
        {state.watched === 'watched' && <label>Appréciation <select value={state.rating}
          onChange={event => feedback(movie, { rating: event.target.value as Feedback['rating'] })}>
          <option value="unknown">Sans note</option><option value="loved">Adoré</option><option value="liked">Aimé</option>
          <option value="neutral">Neutre</option><option value="disliked">Pas aimé</option>
        </select></label>}
      </div>
    </article>
  }

  const savedMovies = isDemo ? demoMovies : profile.movies ?? []
  const queue = savedMovies.filter(movie => profile.feedback[movie.id]?.intent === 'queued')
  const seen = savedMovies.filter(movie => profile.feedback[movie.id]?.watched === 'watched')

  return <>
    <main>
      <header><span className="brand"><Clapperboard aria-hidden="true" /> Ciné<span>Match</span></span><span className="avatar" aria-label="Michel">M</span></header>
      {isDemo && <p className="notice">Mode démonstration · Films et offres fictifs</p>}
      {busy && <p role="status">Recherche en cours…</p>}
      {error && <p role="alert">{error}</p>}
      {storageError && <p role="alert">La sauvegarde locale est indisponible sur ce navigateur.</p>}
      {section === 0 && learning && <Conversation profile={profile} setProfile={updateProfile} onTonight={() => setLearning(false)} />}
      {section === 0 && !learning && <>
        {!session && <div className="intro"><p className="eyebrow">TA SÉANCE PRIVÉE</p><h1>On regarde quoi ce soir ?</h1>
          <p>Moins de recherche. Plus de cinéma.</p>{platformSettings()}<button onClick={() => setLearning(true)}>Parler de mes goûts</button></div>}
        {session && <><button onClick={() => setSession(null)}>Retour</button><h1>Ta séance du soir</h1></>}
        <div className="voice-controls"><Microphone disabled={busy} label="Dire mon envie au micro"
          onAnswer={value => recommend(value, [], true)} /></div>
        <form onSubmit={event => { event.preventDefault(); recommend(input) }}>
          <label htmlFor="request">Parle-moi de ton envie</label>
          <div className="entry"><input id="request" value={input} onChange={event => setInput(event.target.value)} maxLength={500} placeholder="Une histoire vraie, moins de 2 h…" />
            <button type="submit" className="primary" aria-label="Envoyer" disabled={busy || !input.trim()}><Send size={20} /></button></div>
        </form>
        {!session && <div className="controls">{suggestions.map(value => <button key={value} disabled={busy} onClick={() => recommend(value)}>{value}</button>)}</div>}
        {session && <section aria-label="Propositions" aria-live="polite">
          <p className="request">{session.request}</p>
          {session.results.length ? <>
            <h2>{isDemo ? 'Propositions de démonstration' : 'Pour ce soir'}</h2>
            {session.results.map(movie => card(movie, true))}
            <button disabled={busy} onClick={() => recommend(session.request, session.excluded)}>Autres propositions</button>
          </> : <p>{profile.strictAudio ? 'Aucune offre avec audio français confirmé. Tu peux modifier ce filtre dans Mes goûts.' :
            'Aucun autre film vérifiable ne correspond. Essaie une durée plus longue ou une autre plateforme.'}</p>}
        </section>}
      </>}
      {section === 1 && <><h1>À voir</h1>{queue.length ? queue.map(movie => card(movie, true)) : <p>Aucun film enregistré pour le moment.</p>}</>}
      {section === 2 && <><h1>Films vus</h1><label htmlFor="seen-search">Rechercher un film vu</label>
        <input id="seen-search" value={search} onChange={event => setSearch(event.target.value)} />
        {!seen.length && <p>Aucun film déclaré vu.</p>}
        {seen.filter(movie => movie.title.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr').trim())).map(movie => card(movie, true))}
      </>}
      {section === 3 && <><h1>Ton ADN cinéma</h1><label htmlFor="tastes">Mes goûts</label>
        <textarea maxLength={1000} id="tastes" value={profile.tastes} onChange={event => updateProfile(current => ({ ...current, tastes: event.target.value }))} />
        <button onClick={() => { setLearning(true); setSession(null); setSection(0); setError('') }}>Affiner mes goûts avec CinéMatch</button>
        {!!profile.filmNotes && <section aria-label="Ce que tu as aimé">
          <h2>Ce que tu as aimé dans tes films</h2>
          {savedMovies.filter(movie => profile.filmNotes?.[movie.id]).map(movie => <div key={movie.id}>
            <label htmlFor={'film-note-' + movie.id}>{movie.title}</label>
            <textarea id={'film-note-' + movie.id} maxLength={300} value={profile.filmNotes?.[movie.id]}
              onChange={event => {
                const value = event.target.value
                updateProfile(current => ({ ...current, filmNotes: { ...current.filmNotes, [movie.id]: value } }))
              }} />
          </div>)}
        </section>}
        {profile.conversationTastes && <section aria-label="Profil de conversation">
          <h2>Ce que CinéMatch a retenu</h2>
          {([
            ['likes', 'Ce que tu aimes'],
            ['avoids', 'Ce que tu évites'],
            ['titles', 'Films cités'],
          ] as const).map(([field, label]) => <div key={field}>
            <h3>{label}</h3>
            <p>{profile.conversationTastes?.[field].join(' · ') || 'À préciser'}</p>
          </div>)}
        </section>}
        {platformSettings()}
        <label className="check"><input type="checkbox" checked={profile.strictAudio}
          onChange={event => updateProfile(current => ({ ...current, strictAudio: event.target.checked }))} /> Audio français confirmé uniquement</label>
        <button onClick={() => { if (window.confirm('Effacer tes préférences et tes films sur cet appareil ?')) { updateProfile(defaultProfile); setSession(null); setLearning(true); setSection(0) } }}>Effacer mes données</button>
        <p>Données cinéma par <a href="https://www.themoviedb.org/">TMDB</a>. Disponibilités fournies par <a href="https://www.justwatch.com/fr">JustWatch</a>.</p>
        <p>Ce produit utilise l’API TMDB mais n’est ni approuvé ni certifié par TMDB.</p>
        {!isDemo && import.meta.env.PROD && <button onClick={() => void run(async () => {
          await catalogRequest('session', { method: 'DELETE' })
          window.dispatchEvent(new Event('cinematch:session-expired'))
        })}>Se déconnecter</button>}
        <p><a href={isDemo ? '/' : '/?demo'}>{isDemo ? 'Ouvrir le catalogue réel' : 'Ouvrir la démonstration'}</a></p>
      </>}
    </main>
    <nav aria-label="Navigation principale">{sections.map(({ title, icon: Icon }, index) =>
      <button key={title} aria-current={section === index ? 'page' : undefined} onClick={() => setSection(index)}>
        <Icon size={20} aria-hidden="true" />{title}
      </button>)}</nav>
  </>
}

createRoot(document.getElementById('root')!).render(isDemo ? <App /> : <CatalogAccess><App /></CatalogAccess>)
