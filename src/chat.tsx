import { useEffect, useRef } from 'react'
import { verdictLabel, verdictOf, type ConversationView, type Movie, type Profile, type Provider } from './types'
import { PickCard, RateCard, Typing, type Rate } from './ui'

export function Chat({ conversation, profile, busy, onRate, onAudio, onSendRatings }: {
  conversation: ConversationView
  profile: Profile
  busy: boolean
  onRate: Rate
  onAudio: (id: number, platform: Provider, confirmed: boolean) => void
  onSendRatings: (text: string) => void
}) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [conversation.items.length, busy])
  const lastRateIndex = conversation.items.findLastIndex(item => item.kind === 'films' && item.purpose === 'rate')
  const answeredAfter = conversation.items.slice(lastRateIndex + 1).some(item => item.kind === 'text' && item.role === 'user')

  function summary(movies: Movie[]) {
    const rated = movies.map(movie => [movie, verdictLabel(verdictOf(profile.films[movie.id]))] as const)
    const answered = rated.filter(([, label]) => label).map(([movie, label]) => `${movie.title} (${movie.year}) : ${label}`)
    const skipped = rated.filter(([, label]) => !label).map(([movie]) => movie.title)
    return 'Mes avis — ' + answered.join(' ; ') + (skipped.length ? `. Sans avis : ${skipped.join(', ')}.` : '.')
  }

  return <div className="chat" aria-live="polite">
    {conversation.items.map((item, index) => {
      if (item.kind === 'text') return <p key={index} className={'bubble ' + item.role}>{item.text}</p>
      if (item.purpose === 'rate') {
        const ratedCount = item.movies.filter(movie => verdictOf(profile.films[movie.id])).length
        const open = index === lastRateIndex && !answeredAfter
        return <section key={index} className="film-set" aria-label="Films à noter">
          {item.movies.map(movie => <RateCard key={movie.id} movie={movie} profile={profile} onRate={onRate} />)}
          {open && <button className="primary wide" disabled={busy || !ratedCount} onClick={() => onSendRatings(summary(item.movies))}>
            {ratedCount ? (ratedCount > 1 ? `Envoyer mes ${ratedCount} avis` : 'Envoyer mon avis') : 'Donne ton avis sur au moins un film'}</button>}
        </section>
      }
      return <section key={index} className="film-set" aria-label="Propositions pour ce soir">
        {item.movies.map((movie, rank) => <PickCard key={movie.id} movie={movie} rank={rank} profile={profile} onRate={onRate} onAudio={onAudio} />)}
      </section>
    })}
    {busy && <Typing />}
    <div ref={end} />
  </div>
}
