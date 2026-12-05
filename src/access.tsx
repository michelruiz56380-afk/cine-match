import { useEffect, useState, type ReactNode } from 'react'
import { catalogRequest } from './catalog'

export function CatalogAccess({ children }: { children: ReactNode }) {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null)
  const [remember, setRemember] = useState(true)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const expired = () => setAuthenticated(false)
    window.addEventListener('cinematch:session-expired', expired)
    void catalogRequest<{ authenticated: boolean }>('session')
      .then(result => setAuthenticated(result.authenticated))
      .catch(failure => { setError(failure.message); setAuthenticated(false) })
    return () => window.removeEventListener('cinematch:session-expired', expired)
  }, [])

  async function signIn() {
    setBusy(true)
    setError('')
    try {
      await catalogRequest('session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, remember }),
      })
      setPassword('')
      setAuthenticated(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'La connexion a échoué.')
    } finally {
      setBusy(false)
    }
  }

  if (authenticated) return children

  return <main className="access">
    <h1>CinéMatch</h1>
    {authenticated === null ? <p role="status">Vérification de la connexion…</p> :
      <form onSubmit={event => { event.preventDefault(); void signIn() }}>
        <h2>Se connecter au catalogue</h2>
        <label htmlFor="access-password">Mot de passe</label>
        <input id="access-password" type="password" autoComplete="current-password" maxLength={512}
          value={password} onChange={event => setPassword(event.target.value)} required />
        <label className="check"><input type="checkbox" checked={remember}
          onChange={event => setRemember(event.target.checked)} /> Se souvenir de moi pendant 30 jours</label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" type="submit" disabled={busy || !password}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>}
    <a href="/?demo">Ouvrir la démonstration</a>
  </main>
}
