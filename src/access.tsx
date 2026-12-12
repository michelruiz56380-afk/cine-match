import { useEffect, useState, type ReactNode } from 'react'
import { request as catalogRequest } from './api'
import { Logo } from './ui'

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
        body: { password, remember },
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

  return <main className="screen access">
    <Logo />
    <p className="eyebrow">Le cinéma à ton goût</p>
    {authenticated === null ? <p className="muted" role="status">Vérification de la connexion…</p> :
      <form onSubmit={event => { event.preventDefault(); void signIn() }}>
        <h1>Bon retour, Michel</h1>
        <label htmlFor="access-password">Mot de passe</label>
        <input id="access-password" type="password" autoComplete="current-password" maxLength={512}
          value={password} onChange={event => setPassword(event.target.value)} required />
        <label className="switch"><input type="checkbox" checked={remember}
          onChange={event => setRemember(event.target.checked)} /> Se souvenir de moi pendant 30 jours</label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary wide" type="submit" disabled={busy || !password}>
          {busy ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>}
  </main>
}
