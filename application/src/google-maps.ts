import { importLibrary, setOptions } from '@googlemaps/js-api-loader'

const LOAD_TIMEOUT_MS = 15_000

declare global {
  interface Window {
    gm_authFailure?: () => void
  }
}

let configuredKey: string | null = null
let placesPromise: Promise<google.maps.PlacesLibrary> | null = null
let authenticationError: Error | null = null
let rejectAuthentication: ((error: Error) => void) | null = null

const describeError = (error: unknown) => {
  if (error instanceof Error && error.message) return error.message
  if (typeof error === 'string' && error) return error
  return 'Unknown Google Maps error.'
}

const configureGoogleMaps = (apiKey: string) => {
  if (configuredKey && configuredKey !== apiKey) {
    throw new Error('Google Maps was already configured with a different API key. Reload the page after changing .env.local.')
  }
  if (configuredKey) return

  configuredKey = apiKey
  authenticationError = null
  window.gm_authFailure = () => {
    authenticationError = new Error(
      'Google Maps rejected the API key or this website. Check billing, enabled APIs, and website/API key restrictions.',
    )
    rejectAuthentication?.(authenticationError)
  }
  setOptions({
    key: apiKey,
    v: 'weekly',
    language: 'en',
    region: 'SG',
  })
}

const loadPlacesWithDiagnostics = async () => {
  if (authenticationError) {
    throw authenticationError
  }

  let rejectCurrentAuthentication: ((error: Error) => void) | null = null
  const authenticationFailure = new Promise<never>((_, reject) => {
    rejectCurrentAuthentication = reject
    rejectAuthentication = reject
  })
  let timeoutId = 0
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => {
      reject(new Error('Google Maps did not finish loading within 15 seconds. Check the browser Console for an authentication or network error.'))
    }, LOAD_TIMEOUT_MS)
  })

  try {
    const library = await Promise.race([importLibrary('places'), authenticationFailure, timeout])
    if (!library.AutocompleteSessionToken || !library.AutocompleteSuggestion) {
      throw new Error('The loaded Places library does not provide AutocompleteSuggestion. Confirm that Places API (New) is enabled.')
    }
    return library
  } catch (error) {
    throw new Error(`Google Places could not be loaded: ${describeError(error)}`)
  } finally {
    window.clearTimeout(timeoutId)
    if (rejectAuthentication === rejectCurrentAuthentication) rejectAuthentication = null
  }
}

export const loadPlacesLibrary = async (apiKey: string) => {
  if (!apiKey) throw new Error('Google Maps is not configured.')
  configureGoogleMaps(apiKey)

  if (!placesPromise) {
    placesPromise = loadPlacesWithDiagnostics().catch((error) => {
      placesPromise = null
      throw error
    })
  }

  return placesPromise
}
