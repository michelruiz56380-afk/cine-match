import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Bookmark, History, House, RotateCcw, Sparkles, Trash2, UserRound } from 'lucide-react'
import '@fontsource/manrope/400.css'
import '@fontsource/manrope/600.css'
import '@fontsource/manrope/800.css'
import './style.css'
import { CatalogAccess } from './access'
import { loadState, request, resetConversation, resetProfile, setVerdict, talk, updateSettings, type ServerState } from './api'
import { Chat } from './chat'
import { providers, verdicts, verdictOf, type ConversationView, type FilmEntry, type Mode, type Profile, type Provider } from './types'
import { Composer, EmptyState, FilmSheetDialog, Logo, Poster, type Rate } from './ui'

const tabs = [
  { title: 'Ce soir', icon: House },
  { title: 'À voir', icon: Bookmark },
  { title: 'Films vus', icon: History },
  { title: 'Mes goûts', icon: UserRound },
] as const
const suggestions = ['Une histoire vraie prenante', 'Un grand polar', 'Une pépite des années 70', 'Moins de 2 h, pas trop sombre', 'Surprends-moi']

function App() {
  const [state, setState] = useState<ServerState | null>(null)
  const [tab, setTab] = useState(0)
  const [calibrating, setCalibrating] = useState(false)
  const [busy, setBusy] = useState<Mode | null>(null)
  const [error, setError] = useState('')
  const [opened, setOpened] = useState<FilmEntry | null>(null)
  const closeSheet = useCallback(() => setOpened(null), [])

  const refresh = useCallback(() => loadState().then(setState).catch(failure => setError(failure.message)), [])
  useEffect(() => { void refresh() }, [refresh])

  const setProfile = (profile: Profile) => setState(current => current && { ...current, profile })
  const setConversation = (conversation: ConversationView | undefined, mode: Mode) =>
    setState(current => current && { ...current, conversations: { ...current.conversations, [mode]: conversation } })

  async function send(mode: Mode, action: 'start' | 'message', text?: string) {
    if (busy) return
    setBusy(mode)
    setError('')
    if (text && action === 'message') setState(current => {
      const conversation = current?.conversations[mode]
      return current && conversation ? { ...current, conversations: { ...current.conversations,
        [mode]: { ...conversation, items: [...conversation.items, { kind: 'text', role: 'user', text }] } } } : current
    })
    try {
      await talk(mode, action, text, (conversation, profile) => { setConversation(conversation, mode); setProfile(profile) })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'La demande a échoué.')
      void refresh()
    } finally {
      setBusy(null)
    }
  }

  const rate: Rate = (film, verdict) => {
    if (!state) return
    // Optimistic update so the chips respond instantly.
    const films = { ...state.profile.films }
    if (verdict === null) delete films[film.id]
    else films[film.id] = { ...film, ...verdicts.find(value => value.key === verdict)!.patch, updatedAt: new Date().toISOString() }
    setProfile({ ...state.profile, films })
    setVerdict(film, verdict).then(result => setProfile(result.profile)).catch(failure => setError(failure.message))
  }
  const settings = (patch: Record<string, unknown>) =>
    updateSettings(patch).then(result => setProfile(result.profile)).catch(failure => setError(failure.message))
  const audio = (id: number, platform: Provider, confirmed: boolean) => settings({ audio: { id, platform, confirmed } })

  if (!state) return <main className="screen center">{error ? <p className="error" role="alert">{error}</p> : <p className="muted" role="status">Chargement de ton profil…</p>}</main>
  const { profile } = state
  const films = Object.values(profile.films)
  const notice = !state.catalog ? 'Le catalogue TMDB n’est pas configuré sur le serveur.' : !state.agent ? 'Claude n’est pas encore branché : ajoute ANTHROPIC_API_KEY dans Netlify.' : ''

  function chatScreen(mode: Mode) {
    const conversation = state!.conversations[mode]!
    return <>
      <Chat conversation={conversation} profile={profile} busy={busy === mode} onRate={rate} onAudio={audio}
        onSendRatings={text => void send(mode, 'message', text)} />
      <div className="dock">
        {mode === 'tonight' && conversation.items.some(item => item.kind === 'films') &&
          <button className="chip" disabled={!!busy} onClick={() => void send(mode, 'message', 'Autres propositions, s’il te plaît.')}>Autres propositions</button>}
        <Composer busy={!!busy} placeholder={mode === 'taste' ? 'Réponds ou parle-moi de tes goûts…' : 'Précise ton envie…'}
          onSend={text => void send(mode, 'message', text)} />
      </div>
    </>
  }

  if (calibrating) {
    const conversation = state.conversations.taste
    return <main className="screen chat-screen">
      <header className="bar">
        <button className="icon-button ghost" onClick={() => setCalibrating(false)} aria-label="Retour"><ArrowLeft size={20} /></button>
        <h1 className="bar-title">Affiner mes goûts</h1>
        <button className="icon-button ghost" disabled={!!busy} aria-label="Nouvelle série de tests"
          onClick={() => void resetConversation('taste').then(() => send('taste', 'start'))}><RotateCcw size={18} /></button>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {conversation ? chatScreen('taste') : <EmptyState icon={Sparkles} title="On fait connaissance ?">
        <p>Je te montre quelques films, tu me dis d’un geste ce que tu en penses. À chaque série, j’affine ton profil.</p>
        <button className="primary" disabled={!!busy || !state.agent} onClick={() => void send('taste', 'start')}>Commencer les tests</button>
      </EmptyState>}
      {busy === 'taste' && !conversation && <p className="muted" role="status">CinéMatch prépare une série…</p>}
    </main>
  }

  const queue = films.filter(film => film.intent === 'want' && film.watched !== 'yes')
  const seen = films.filter(film => film.watched === 'yes')
  const tonight = state.conversations.tonight
  const rated = films.filter(film => film.rating).length

  return <>
    <main className={'screen' + (tab === 0 && tonight ? ' chat-screen' : '')}>
      <header className="bar">
        <Logo />
        {tab === 0 && tonight && <button className="chip" disabled={!!busy} onClick={() => void resetConversation('tonight').then(() => setConversation(undefined, 'tonight'))}>Nouvelle séance</button>}
      </header>
      {notice && <p className="notice">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {tab === 0 && (tonight ? chatScreen('tonight') : <section className="hero">
        <p className="eyebrow">Ta séance privée</p>
        <h1>On regarde quoi ce soir ?</h1>
        <p className="muted">Dis-moi ton envie. Je fouille tout le catalogue de tes abonnements, pas seulement les nouveautés.</p>
        <div className="chips" role="group" aria-label="Mes plateformes">
          {providers.map(provider => <button key={provider} className="chip platform-chip" aria-pressed={profile.providers.includes(provider)}
            onClick={() => settings({ providers: profile.providers.includes(provider) ? profile.providers.filter(value => value !== provider) : [...profile.providers, provider] })}>{provider}</button>)}
        </div>
        <Composer busy={!!busy} placeholder="Une histoire vraie, moins de 2 h…" onSend={text => void send('tonight', 'start', text)} />
        <div className="chips suggestions">
          {suggestions.map(value => <button key={value} className="chip" disabled={!!busy || !state.agent} onClick={() => void send('tonight', 'start', value)}>{value}</button>)}
        </div>
        {busy === 'tonight' && <p className="muted" role="status">CinéMatch cherche dans tes catalogues…</p>}
        <button className="card-link" onClick={() => setCalibrating(true)}>
          <Sparkles size={20} aria-hidden="true" />
          <span><b>Affiner mes goûts</b><br /><span className="muted">{rated} film{rated > 1 ? 's' : ''} noté{rated > 1 ? 's' : ''} · quelques tests pour mieux te connaître</span></span>
        </button>
      </section>)}

      {tab === 1 && <section>
        <h1>À voir</h1>
        {queue.length ? <ul className="list">{queue.map(film => <FilmRow key={film.id} film={film} onRate={rate} onOpen={setOpened} actions={[['vu', 'Vu'], [null, 'Retirer']]} />)}</ul>
          : <EmptyState icon={Bookmark} title="Ta liste est vide"><p>Marque « À voir » ou « Pas vu, envie » sur une fiche pour la retrouver ici.</p></EmptyState>}
      </section>}

      {tab === 2 && <Seen films={seen} onRate={rate} onOpen={setOpened} />}

      {tab === 3 && <Tastes profile={profile} usage={state.usage} onCalibrate={() => setCalibrating(true)} onSettings={settings}
        onReset={async () => { await resetProfile(); await refresh() }} />}
    </main>
    <nav className="tabs" aria-label="Navigation principale">{tabs.map(({ title, icon: Icon }, index) =>
      <button key={title} aria-current={tab === index ? 'page' : undefined} onClick={() => setTab(index)}>
        <Icon size={22} aria-hidden="true" /><span>{title}</span>
      </button>)}</nav>
    {opened && <FilmSheetDialog film={profile.films[opened.id] ?? opened} profile={profile} onRate={rate} onAudio={audio} onClose={closeSheet} />}
  </>
}

function FilmRow({ film, onRate, onOpen, actions }: { film: FilmEntry; onRate: Rate; onOpen: (film: FilmEntry) => void; actions: [Parameters<Rate>[1], string][] }) {
  return <li className="film-row">
    <button className="film-open" onClick={() => onOpen(film)} aria-label={'Ouvrir la fiche de ' + film.title}>
      <Poster src={film.poster} title={film.title} />
      <div><h3>{film.title}</h3><p className="meta">{film.year || ''}<span className="hint"> · Voir la fiche</span></p></div>
    </button>
    <div className="row-actions">{actions.map(([verdict, label]) =>
      <button key={label} className="chip small" onClick={() => onRate(film, verdict)}>{label}</button>)}</div>
  </li>
}

function Seen({ films, onRate, onOpen }: { films: FilmEntry[]; onRate: Rate; onOpen: (film: FilmEntry) => void }) {
  const [search, setSearch] = useState('')
  const shown = films.filter(film => film.title.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr').trim()))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return <section>
    <h1>Films vus</h1>
    <input className="search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Rechercher un film vu" aria-label="Rechercher un film vu" />
    {!films.length && <EmptyState icon={History} title="Aucun film vu pour l’instant" />}
    <ul className="grid">{shown.map(film => <li key={film.id} className="grid-item">
      <button className="film-open stacked" onClick={() => onOpen(film)} aria-label={'Ouvrir la fiche de ' + film.title}>
        <Poster src={film.poster} title={film.title} />
        <h3>{film.title}</h3>
      </button>
      <select aria-label={'Avis sur ' + film.title} value={verdictOf(film)}
        onChange={event => onRate(film, event.target.value === 'remove' ? null : event.target.value as Parameters<Rate>[1])}>
        {verdicts.filter(verdict => ['adore', 'aime', 'bof', 'pas_aime', 'vu'].includes(verdict.key)).map(verdict =>
          <option key={verdict.key} value={verdict.key}>{verdict.key === 'vu' ? 'Vu, sans avis' : verdict.label}</option>)}
        <option value="remove">Retirer</option>
      </select>
    </li>)}</ul>
  </section>
}

function Tastes({ profile, usage, onCalibrate, onSettings, onReset }: {
  profile: Profile; usage: ServerState['usage']; onCalibrate: () => void; onSettings: (patch: Record<string, unknown>) => void; onReset: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ summary: '', likes: '', avoids: '', hypotheses: '' })
  const counts = (['adore', 'aime', 'bof', 'pas_aime'] as const).map(key => [key, Object.values(profile.films).filter(film => film.rating === key).length] as const)
  function edit() {
    setDraft({ summary: profile.summary, likes: profile.likes.join('\n'), avoids: profile.avoids.join('\n'), hypotheses: profile.hypotheses.join('\n') })
    setEditing(true)
  }
  const lines = (value: string) => value.split('\n').map(line => line.trim()).filter(Boolean)
  return <section className="tastes">
    <p className="eyebrow">Mes goûts</p>
    <h1>Ton ADN cinéma</h1>
    {editing ? <form className="edit" onSubmit={event => {
      event.preventDefault()
      onSettings({ summary: draft.summary, likes: lines(draft.likes), avoids: lines(draft.avoids), hypotheses: lines(draft.hypotheses) })
      setEditing(false)
    }}>
      <label>Portrait<textarea rows={4} value={draft.summary} onChange={event => setDraft({ ...draft, summary: event.target.value })} /></label>
      <label>Ce que tu aimes (une ligne par goût)<textarea rows={4} value={draft.likes} onChange={event => setDraft({ ...draft, likes: event.target.value })} /></label>
      <label>Ce que tu évites<textarea rows={3} value={draft.avoids} onChange={event => setDraft({ ...draft, avoids: event.target.value })} /></label>
      <label>Pistes à vérifier<textarea rows={3} value={draft.hypotheses} onChange={event => setDraft({ ...draft, hypotheses: event.target.value })} /></label>
      <div className="chips"><button className="primary" type="submit">Enregistrer</button><button type="button" className="chip" onClick={() => setEditing(false)}>Annuler</button></div>
    </form> : <>
      <p className="portrait">{profile.summary || 'Ton portrait apparaîtra ici après quelques tests.'}</p>
      {([['Tu aimes', profile.likes], ['Tu évites', profile.avoids], ['À vérifier', profile.hypotheses]] as const).map(([label, values]) => !!values.length &&
        <div key={label}><h2>{label}</h2><div className="chips">{values.map(value => <span key={value} className="tag">{value}</span>)}</div></div>)}
      <p className="muted small">{counts.map(([key, count]) => `${count} ${verdicts.find(verdict => verdict.key === key)!.label.toLowerCase()}`).join(' · ')}</p>
      <div className="chips"><button className="primary" onClick={onCalibrate}><Sparkles size={18} aria-hidden="true" /> Affiner mes goûts</button>
        <button className="chip" onClick={edit}>Modifier</button></div>
    </>}

    <h2>Mes abonnements</h2>
    <div className="chips">{providers.map(provider => <button key={provider} className="chip platform-chip" aria-pressed={profile.providers.includes(provider)}
      onClick={() => onSettings({ providers: profile.providers.includes(provider) ? profile.providers.filter(value => value !== provider) : [...profile.providers, provider] })}>{provider}</button>)}</div>
    <label className="switch"><input type="checkbox" checked={profile.strictAudio} onChange={event => onSettings({ strictAudio: event.target.checked })} />
      <span>Uniquement les films dont tu as confirmé l’audio français</span></label>

    <h2>Usage de l’IA ce mois-ci</h2>
    <p className="muted">{usage.spent.toFixed(2)} $ sur un plafond de {usage.cap} $ (estimation de l’application, distincte de la facture Anthropic).</p>

    <h2>Données</h2>
    <p className="muted small">Ton profil est enregistré sur ton site Netlify et partagé entre ton Mac et ton iPhone.</p>
    <div className="chips">
      <button className="chip" onClick={() => { void request('session', { method: 'DELETE' }).then(() => window.dispatchEvent(new Event('cinematch:session-expired'))) }}>Se déconnecter</button>
      <button className="chip danger" onClick={() => { if (window.confirm('Effacer tout ton profil et tes conversations ?')) void onReset() }}><Trash2 size={16} aria-hidden="true" /> Tout effacer</button>
    </div>
    <p className="fine">Données cinéma : <a href="https://www.themoviedb.org/">TMDB</a>. Disponibilités : <a href="https://www.justwatch.com/fr">JustWatch</a>. Ce produit utilise l’API TMDB mais n’est ni approuvé ni certifié par TMDB. Conversation : Claude, d’Anthropic.</p>
  </section>
}

createRoot(document.getElementById('root')!).render(<StrictMode><CatalogAccess><App /></CatalogAccess></StrictMode>)
