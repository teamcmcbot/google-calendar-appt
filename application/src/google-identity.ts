declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string
            scope: string
            callback: (response: TokenResponse) => void
            error_callback?: (error: { type?: string }) => void
          }): { requestAccessToken(options?: { prompt?: string }): void }
          revoke(token: string, callback?: () => void): void
        }
      }
    }
  }
}

type TokenResponse = { access_token?: string; expires_in?: number; error?: string }

export type GoogleProfile = {
  email: string
  name: string
  picture?: string
}

let scriptPromise: Promise<void> | null = null

const loadScript = () => {
  if (window.google) return Promise.resolve()
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Google authorization could not be loaded.'))
    document.head.append(script)
  })
  return scriptPromise
}

export const requestGoogleToken = async (clientId: string) => {
  await loadScript()
  return new Promise<{ accessToken: string; expiresAt: number }>((resolve, reject) => {
    const client = window.google?.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly', 'https://www.googleapis.com/auth/calendar.events'].join(' '),
      callback: (response) => {
        if (response.error || !response.access_token) reject(new Error(response.error || 'Google authorization failed.'))
        else resolve({ accessToken: response.access_token, expiresAt: Date.now() + (response.expires_in || 3600) * 1000 })
      },
      error_callback: () => reject(new Error('The Google authorization window was closed or unavailable.')),
    })
    if (!client) reject(new Error('Google Identity Services is unavailable.'))
    else client.requestAccessToken({ prompt: 'consent' })
  })
}

export const revokeGoogleToken = (token: string) => window.google?.accounts.oauth2.revoke(token)

export const loadGoogleProfile = async (accessToken: string): Promise<GoogleProfile> => {
  const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) throw new Error('Google profile could not be loaded.')
  const profile = await response.json() as { email?: string; name?: string; picture?: string }
  return {
    email: profile.email || '',
    name: profile.name || profile.email || 'Google account',
    picture: profile.picture,
  }
}
