import { useEffect, useState } from 'react'
import { Bookmark, Check, Clapperboard, Clock, ExternalLink, Film, Mic, Send, Square, Volume2, X } from 'lucide-react'
import { loadFilm } from './api'
import { rateVerdicts, verdictOf, verdicts, type FilmEntry, type FilmSheet, type Movie, type Profile, type Provider, type VerdictKey } from './types'
import { speechRecognition } from './voice'

export function Logo() {
  return <span className="logo">
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M4 12h24v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path d="M4 12 3.2 7.6a2 2 0 0 1 1.6-2.3L24.5 2a2 2 0 0 1 2.3 1.6l.6 3.4L4 12z" />
      <path d="m9.5 5 3 5.2M16 3.9l3 5.2M22.4 2.8l2.6 4.4" />
      <path d="m14 16.5 6 3.5-6 3.5z" fill="currentColor" />
    </svg>
    <span>Ciné<b>Match</b></span>
  </span>
}

export function Poster({ src, title }: { src?: string; title: string }) {
  const [failed, setFailed] = useState(false)
  return src && !failed
    ? <img className="poster" src={src} alt={'Affiche de ' + title} loading="lazy" onError={() => setFailed(true)} />
    : <div className="poster empty" role="img" aria-label={'Affiche indisponible pour ' + title}><Film size={28} /></div>
}

function meta(movie: Movie) {
  return [movie.year || null, movie.minutes ? `${Math.floor(movie.minutes / 60)} h ${String(movie.minutes % 60).padStart(2, '0')}` : null,
    movie.genres.slice(0, 2).join(', ') || null].filter(Boolean).join(' · ')
}

export type Rate = (film: Pick<FilmEntry, 'id' | 'title' | 'year' | 'poster'>, verdict: VerdictKey | null) => void

/** Compact card used during calibration: one tap gives an opinion. */
export function RateCard({ movie, profile, onRate }: { movie: Movie; profile: Profile; onRate: Rate }) {
  const current = verdictOf(profile.films[movie.id])
  return <article className="rate-card">
    <Poster src={movie.poster} title={movie.title} />
    <div className="rate-body">
      <h3>{movie.title}</h3>
      <p className="meta">{meta(movie)}{movie.director ? ' · ' + movie.director : ''}</p>
      {movie.synopsis && <p className="synopsis clamp">{movie.synopsis}</p>}
    </div>
    <div className="verdicts" role="group" aria-label={'Ton avis sur ' + movie.title}>
        {rateVerdicts.map(verdict => <button key={verdict.key} className="chip" aria-pressed={current === verdict.key}
          onClick={() => onRate({ id: movie.id, title: movie.title, year: movie.year, poster: movie.poster }, current === verdict.key ? null : verdict.key)}>
          {verdict.label}</button>)}
    </div>
  </article>
}

/** Large card for tonight's proposals. */
export function PickCard({ movie, profile, rank, onRate, onAudio, openSynopsis = false }: {
  movie: Movie | FilmSheet; profile: Profile; rank: number; onRate: Rate; onAudio: (id: number, platform: Provider, confirmed: boolean) => void
  openSynopsis?: boolean
}) {
  const current = verdictOf(profile.films[movie.id])
  const film = { id: movie.id, title: movie.title, year: movie.year, poster: movie.poster }
  const actions: { key: VerdictKey; label: string }[] = [
    { key: 'want', label: 'À voir' }, { key: 'vu', label: 'Déjà vu' }, { key: 'not_interested', label: 'Pas intéressé' }, { key: 'unsure', label: 'Je ne sais plus' },
  ]
  return <article className="pick-card">
    {rank === 0 && <span className="badge">Premier choix</span>}
    <div className="pick-top">
      <Poster src={movie.poster} title={movie.title} />
      <div>
        <h3>{movie.title}</h3>
        {movie.originalTitle && <p className="meta">{movie.originalTitle}</p>}
        <p className="meta">{meta(movie)}</p>
        {movie.director && <p className="meta">Réalisation · {movie.director}</p>}
        {!!movie.cast.length && <p className="meta">Avec {movie.cast.slice(0, 3).join(', ')}</p>}
      </div>
    </div>
    {movie.reason && <p className="reason">{movie.reason}</p>}
    {movie.synopsis && <details open={openSynopsis}><summary>Synopsis</summary><p className="synopsis">{movie.synopsis}</p></details>}
    <div className="platforms">
      {movie.platforms.map(platform => {
        const confirmed = profile.audio[movie.id]?.includes(platform) ?? false
        return <div key={platform} className="platform-row">
          <span className="platform">{platform}</span>
          <button className="link" onClick={() => onAudio(movie.id, platform, !confirmed)} aria-pressed={confirmed}>
            <Volume2 size={14} aria-hidden="true" /> {confirmed ? 'Audio français confirmé' : 'Audio français à vérifier'}
          </button>
        </div>
      })}
      {'otherSubscriptions' in movie && <>
        {!movie.platforms.length && <p className="meta">Pas inclus dans tes abonnements en France pour le moment.</p>}
        {!!movie.otherSubscriptions.length && <p className="meta">Aussi inclus dans · {movie.otherSubscriptions.join(', ')}</p>}
        {!!movie.rentOrBuy.length && <p className="meta">En location ou à l’achat · {movie.rentOrBuy.join(', ')}</p>}
        {!movie.platforms.length && !movie.otherSubscriptions.length && !movie.rentOrBuy.length &&
          <p className="meta">Aucune offre de streaming connue en France.</p>}
        {movie.link && <a className="link" href={movie.link} target="_blank" rel="noreferrer">
          <ExternalLink size={14} aria-hidden="true" /> Toutes les offres (TMDB / JustWatch)</a>}
      </>}
      {movie.checkedAt && <p className="fine">{movie.platforms.length ? 'Inclus dans l’abonnement en France · ' : 'Offres en France '}vérifié le {new Date(movie.checkedAt).toLocaleDateString('fr-FR')} · TMDB / JustWatch</p>}
    </div>
    <div className="chips">
      {actions.map(action => <button key={action.key} className="chip" aria-pressed={current === action.key}
        onClick={() => onRate(film, current === action.key ? null : action.key)}>{action.label}</button>)}
    </div>
    {current === 'vu' && <div className="chips">{verdicts.slice(0, 4).map(verdict =>
      <button key={verdict.key} className="chip small" onClick={() => onRate(film, verdict.key)}>{verdict.label}</button>)}</div>}
  </article>
}

/** Film sheet opened from a list (À voir, Films vus): details and where to watch it in France, fetched fresh from TMDB. */
export function FilmSheetDialog({ film, profile, onRate, onAudio, onClose }: {
  film: FilmEntry; profile: Profile; onRate: Rate; onAudio: (id: number, platform: Provider, confirmed: boolean) => void; onClose: () => void
}) {
  const [sheet, setSheet] = useState<FilmSheet | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    setSheet(null)
    setError('')
    loadFilm(film.id).then(value => { if (live) setSheet(value) }, (failure: Error) => { if (live) setError(failure.message) })
    return () => { live = false }
  }, [film.id])
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', close)
    document.body.classList.add('sheet-open')
    return () => { window.removeEventListener('keydown', close); document.body.classList.remove('sheet-open') }
  }, [onClose])
  // Keep the platforms Michel subscribes to in sync with his settings without refetching.
  const shown = sheet && { ...sheet, platforms: [...new Set([...sheet.platforms, ...sheet.otherSubscriptions])]
    .filter((name): name is Provider => profile.providers.includes(name as Provider)),
  otherSubscriptions: [...new Set([...sheet.platforms, ...sheet.otherSubscriptions])].filter(name => !profile.providers.includes(name as Provider)) }
  return <div className="sheet-backdrop" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="sheet" role="dialog" aria-modal="true" aria-label={'Fiche de ' + film.title}>
      <button className="icon-button ghost sheet-close" onClick={onClose} aria-label="Fermer la fiche"><X size={20} /></button>
      {shown ? <PickCard movie={shown} profile={profile} rank={-1} onRate={onRate} onAudio={onAudio} openSynopsis />
        : error ? <p className="error" role="alert">{error}</p>
        : <p className="muted" role="status">Chargement de la fiche de {film.title}…</p>}
    </div>
  </div>
}

export function MicButton({ disabled, onText, onInterim }: { disabled?: boolean; onText: (text: string) => void; onInterim: (text: string) => void }) {
  const Recognition = speechRecognition()
  const [listening, setListening] = useState<null | { stop(): void }>(null)
  const [error, setError] = useState('')
  if (!Recognition) return null
  function listen() {
    if (listening) { listening.stop(); return }
    setError('')
    const speech = new Recognition!()
    speech.lang = 'fr-FR'
    speech.interimResults = true
    speech.continuous = true
    let finalText = ''
    speech.onresult = event => {
      let interim = ''
      finalText = ''
      for (const result of Array.from(event.results)) {
        if (result.isFinal) finalText += result[0].transcript
        else interim += result[0].transcript
      }
      onInterim((finalText + ' ' + interim).trim())
    }
    speech.onerror = event => setError(event.error === 'not-allowed'
      ? 'Micro refusé : autorise-le dans Safari ou utilise la dictée du clavier.' : event.error === 'no-speech' ? '' : 'Je n’ai pas bien entendu. Réessaie ou écris.')
    speech.onend = () => {
      setListening(null)
      if (finalText.trim()) onText(finalText.trim())
    }
    try { speech.start(); setListening(speech) } catch { setError('Micro indisponible. Utilise la dictée du clavier.') }
  }
  return <>
    <button type="button" className={'icon-button mic' + (listening ? ' live' : '')} disabled={disabled} onClick={listen}
      aria-label={listening ? 'J’ai fini' : 'Parler'}>{listening ? <Square size={18} /> : <Mic size={20} />}</button>
    {error && <p className="error" role="alert">{error}</p>}
  </>
}

export function Composer({ busy, placeholder, onSend }: { busy: boolean; placeholder: string; onSend: (text: string) => void }) {
  const [text, setText] = useState('')
  function send(value = text) {
    if (!value.trim() || busy) return
    onSend(value.trim())
    setText('')
  }
  return <form className="composer" onSubmit={event => { event.preventDefault(); send() }}>
    <MicButton disabled={busy} onInterim={setText} onText={value => send(value)} />
    <input value={text} onChange={event => setText(event.target.value)} maxLength={1500} placeholder={placeholder} aria-label="Ton message" enterKeyHint="send" />
    <button type="submit" className="icon-button primary" disabled={busy || !text.trim()} aria-label="Envoyer"><Send size={18} /></button>
  </form>
}

export function Typing() {
  return <div className="bubble assistant typing" role="status" aria-label="CinéMatch réfléchit"><span /><span /><span /></div>
}

export function EmptyState({ icon: Icon = Clapperboard, title, children }: { icon?: typeof Clapperboard; title: string; children?: React.ReactNode }) {
  return <div className="empty-state"><Icon size={32} aria-hidden="true" /><h2>{title}</h2>{children}</div>
}

export { Bookmark, Check, Clock }
