import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { speechRecognition } from './voice'

export function Microphone({ disabled, onAnswer, onListening, label = 'Répondre au micro' }: {
  disabled?: boolean
  onAnswer: (value: string) => void
  onListening?: (listening: boolean) => void
  label?: string
}) {
  const Recognition = speechRecognition()
  const recognition = useRef<InstanceType<NonNullable<ReturnType<typeof speechRecognition>>> | null>(null)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => () => {
    if (recognition.current) {
      recognition.current.onend = recognition.current.onerror = recognition.current.onresult = null
      recognition.current.abort()
    }
  }, [])

  if (!Recognition) return null
  const NativeRecognition = Recognition

  function updateListening(value: boolean) {
    setListening(value)
    onListening?.(value)
  }

  function listen() {
    if (listening) { recognition.current?.stop(); return }
    setError('')
    window.speechSynthesis?.cancel()
    const speech = new NativeRecognition()
    recognition.current = speech
    speech.lang = 'fr-FR'
    speech.onresult = event => {
      const value = event.results[0]?.[0]?.transcript
      updateListening(false)
      if (value) onAnswer(value)
    }
    speech.onerror = event => {
      updateListening(false)
      setError(event.error === 'not-allowed' ? 'Autorise le micro dans Safari ou utilise la dictée du clavier.'
        : 'Je n’ai pas pu capter ta réponse. Réessaie ou écris-la.')
    }
    speech.onend = () => updateListening(false)
    try { speech.start(); updateListening(true) }
    catch { setError('Le micro est indisponible. Tu peux utiliser la dictée du clavier.') }
  }

  return <>
    <button className="primary mic" type="button" disabled={disabled} onClick={listen}
      aria-label={listening ? 'Arrêter le micro' : label}>{listening ? <Square /> : <Mic />}</button>
    {listening && <p role="status">Je t’écoute…</p>}
    {error && <p role="alert">{error}</p>}
  </>
}
