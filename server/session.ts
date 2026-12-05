import { createHmac, timingSafeEqual } from 'node:crypto'

const cookieName = '__Host-cinematch'
const cookieAttributes = 'Path=/; Secure; HttpOnly; SameSite=Strict'

export function secureEquals(input: string, expected: string) {
  const given = Buffer.from(input)
  const wanted = Buffer.from(expected)
  return given.length === wanted.length && timingSafeEqual(given, wanted)
}

function signature(expires: string, secret: string) {
  return createHmac('sha256', secret).update('cinematch-session:' + expires).digest('base64url')
}

export function sessionCookie(secret: string, remember: boolean) {
  const seconds = remember ? 30 * 24 * 60 * 60 : 12 * 60 * 60
  const expires = String(Math.floor(Date.now() / 1000) + seconds)
  return `${cookieName}=${expires}.${signature(expires, secret)}; ${cookieAttributes}${remember ? '; Max-Age=' + seconds : ''}`
}

export function clearSessionCookie() {
  return `${cookieName}=; ${cookieAttributes}; Max-Age=0`
}

export function validSession(request: Request, secret: string) {
  const prefix = cookieName + '='
  const value = request.headers.get('cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(prefix))?.slice(prefix.length)
  const match = value?.match(/^(\d{10})\.([\w-]{43})$/)
  return !!match && Number(match[1]) > Math.floor(Date.now() / 1000) &&
    secureEquals(match[2], signature(match[1], secret))
}
