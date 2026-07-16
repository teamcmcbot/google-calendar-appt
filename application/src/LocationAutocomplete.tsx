import { useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { loadPlacesLibrary } from './google-maps'

type Props = {
  apiKey: string
  id: string
  value: string
  placeholder?: string
  onChange(value: string): void
}

const singaporeBounds: google.maps.LatLngBoundsLiteral = {
  south: 1.15,
  west: 103.58,
  north: 1.48,
  east: 104.1,
}

const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]/g, '')

const locationText = (prediction: google.maps.places.PlacePrediction, formattedAddress?: string | null) => {
  const fallback = prediction.text.text
  if (!formattedAddress) return fallback
  const name = prediction.mainText?.text.trim()
  if (!name || normalize(formattedAddress).includes(normalize(name))) return formattedAddress
  return `${name}, ${formattedAddress}`
}

export function LocationAutocomplete({ apiKey, id, value, placeholder, onChange }: Props) {
  const listId = useId()
  const [focused, setFocused] = useState(false)
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [predictions, setPredictions] = useState<google.maps.places.PlacePrediction[]>([])
  const tokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null)
  const requestRef = useRef(0)
  const blurTimerRef = useRef<number | null>(null)
  const enabled = Boolean(apiKey)
  const query = value.trim()
  const open = focused && enabled && query.length >= 3 && (loading || searched || Boolean(error))

  useEffect(() => () => {
    if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current)
  }, [])

  useEffect(() => {
    if (!focused || !enabled || query.length < 3 || selecting) {
      if (query.length === 0) tokenRef.current = null
      setPredictions([])
      setLoading(false)
      setSearched(false)
      setError(null)
      setActiveIndex(-1)
      return
    }

    const requestId = ++requestRef.current
    setLoading(true)
    setError(null)
    const timer = window.setTimeout(async () => {
      try {
        const { AutocompleteSessionToken, AutocompleteSuggestion } = await loadPlacesLibrary(apiKey)
        if (!tokenRef.current) tokenRef.current = new AutocompleteSessionToken()
        const result = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query,
          includedRegionCodes: ['sg'],
          locationRestriction: singaporeBounds,
          language: 'en-SG',
          region: 'sg',
          sessionToken: tokenRef.current,
        })
        if (requestId !== requestRef.current) return
        setPredictions(result.suggestions.flatMap((suggestion) => suggestion.placePrediction ? [suggestion.placePrediction] : []))
        setSearched(true)
        setActiveIndex(-1)
      } catch (caughtError) {
        if (requestId !== requestRef.current) return
        const message = caughtError instanceof Error ? caughtError.message : String(caughtError)
        console.error('[LocationAutocomplete] Google Places search failed:', caughtError)
        setPredictions([])
        setSearched(true)
        setError(message)
      } finally {
        if (requestId === requestRef.current) setLoading(false)
      }
    }, 300)

    return () => window.clearTimeout(timer)
  }, [apiKey, enabled, focused, query, selecting])

  const choose = async (prediction: google.maps.places.PlacePrediction) => {
    requestRef.current += 1
    setSelecting(true)
    setLoading(true)
    setError(null)
    try {
      const place = prediction.toPlace()
      await place.fetchFields({ fields: ['formattedAddress'] })
      onChange(locationText(prediction, place.formattedAddress))
      tokenRef.current = null
      setPredictions([])
      setSearched(false)
      setFocused(false)
    } catch (caughtError) {
      console.error('[LocationAutocomplete] Google Place details failed:', caughtError)
      onChange(prediction.text.text)
      tokenRef.current = null
      setPredictions([])
      setError(caughtError instanceof Error ? caughtError.message : String(caughtError))
      setSearched(true)
      setFocused(false)
    } finally {
      setSelecting(false)
      setLoading(false)
    }
  }

  const onInput = (event: ChangeEvent<HTMLInputElement>) => {
    if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current)
    setFocused(true)
    setSelecting(false)
    onChange(event.target.value)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open || predictions.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((current) => current >= predictions.length - 1 ? 0 : current + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((current) => current <= 0 ? predictions.length - 1 : current - 1)
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault()
      void choose(predictions[activeIndex])
    } else if (event.key === 'Escape') {
      setPredictions([])
      setSearched(false)
    }
  }

  return (
    <div className="location-autocomplete">
      <input
        id={id}
        value={value}
        onChange={onInput}
        onFocus={() => {
          if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current)
          setFocused(true)
        }}
        onBlur={() => {
          blurTimerRef.current = window.setTimeout(() => setFocused(false), 120)
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
      />

      {open && (
        <div className="location-suggestions">
          {predictions.length > 0 && (
            <ul id={listId} role="listbox" aria-label="Singapore locations">
              {predictions.map((prediction, index) => (
                <li
                  id={`${listId}-${index}`}
                  key={prediction.placeId}
                  role="option"
                  aria-selected={index === activeIndex}
                >
                  <button
                    type="button"
                    className={index === activeIndex ? 'active' : ''}
                    onPointerDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => void choose(prediction)}
                  >
                    <strong>{prediction.mainText?.text ?? prediction.text.text}</strong>
                    {prediction.secondaryText?.text && <span>{prediction.secondaryText.text}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="location-suggestions-footer" role="status">
            <span>{selecting ? 'Adding location…' : loading ? 'Searching Singapore…' : error ? import.meta.env.DEV ? error : 'Suggestions unavailable. You can keep typing.' : predictions.length === 0 ? 'No Singapore locations found. You can keep this text.' : ''}</span>
            <img src="https://maps.gstatic.com/mapfiles/api-3/images/powered-by-google-on-white3.png" alt="Powered by Google" />
          </div>
        </div>
      )}
    </div>
  )
}
