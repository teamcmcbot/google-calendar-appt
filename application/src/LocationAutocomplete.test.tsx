import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPlacesLibrary } from './google-maps'
import { LocationAutocomplete } from './LocationAutocomplete'

vi.mock('./google-maps', () => ({ loadPlacesLibrary: vi.fn() }))

const fetchAutocompleteSuggestions = vi.fn()
const fetchFields = vi.fn()

const prediction = {
  placeId: 'tts-place',
  mainText: { text: 'Tan Tock Seng Hospital' },
  secondaryText: { text: 'Jalan Tan Tock Seng, Singapore' },
  text: { text: 'Tan Tock Seng Hospital, Jalan Tan Tock Seng, Singapore' },
  toPlace: () => ({
    formattedAddress: '11 Jln Tan Tock Seng, Singapore 308433',
    fetchFields,
  }),
} as unknown as google.maps.places.PlacePrediction

describe('LocationAutocomplete', () => {
  beforeEach(() => {
    fetchAutocompleteSuggestions.mockReset()
    fetchFields.mockReset()
    vi.mocked(loadPlacesLibrary).mockReset()
    vi.mocked(loadPlacesLibrary).mockResolvedValue({
      AutocompleteSessionToken: class {},
      AutocompleteSuggestion: { fetchAutocompleteSuggestions },
    } as unknown as google.maps.PlacesLibrary)
    fetchAutocompleteSuggestions.mockResolvedValue({ suggestions: [{ placePrediction: prediction }] })
    fetchFields.mockResolvedValue(undefined)
  })

  it('remains a normal editable field when no API key is configured', () => {
    const onChange = vi.fn()
    render(<LocationAutocomplete apiKey="" id="location" value="" onChange={onChange} />)

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Home' } })

    expect(onChange).toHaveBeenCalledWith('Home')
    expect(loadPlacesLibrary).not.toHaveBeenCalled()
  })

  it('searches only Singapore after three characters', async () => {
    render(<LocationAutocomplete apiKey="maps-key" id="location" value="Tan" onChange={vi.fn()} />)

    fireEvent.focus(screen.getByRole('combobox'))

    await waitFor(() => expect(fetchAutocompleteSuggestions).toHaveBeenCalledTimes(1))
    expect(fetchAutocompleteSuggestions).toHaveBeenCalledWith(expect.objectContaining({
      input: 'Tan',
      includedRegionCodes: ['sg'],
      region: 'sg',
      locationRestriction: { south: 1.15, west: 103.58, north: 1.48, east: 104.1 },
    }))
    expect(fetchAutocompleteSuggestions.mock.calls[0][0]).not.toHaveProperty('inputOffset')
    expect(await screen.findByText('Tan Tock Seng Hospital')).toBeInTheDocument()
  })

  it('uses the selected place name and canonical formatted address', async () => {
    const onChange = vi.fn()
    render(<LocationAutocomplete apiKey="maps-key" id="location" value="Tan" onChange={onChange} />)
    fireEvent.focus(screen.getByRole('combobox'))

    fireEvent.click(await screen.findByRole('button', { name: /Tan Tock Seng Hospital/i }))

    await waitFor(() => {
      expect(fetchFields).toHaveBeenCalledWith({ fields: ['formattedAddress'] })
      expect(onChange).toHaveBeenCalledWith('Tan Tock Seng Hospital, 11 Jln Tan Tock Seng, Singapore 308433')
    })
  })

  it('supports keyboard selection', async () => {
    const onChange = vi.fn()
    render(<LocationAutocomplete apiKey="maps-key" id="location" value="Tan" onChange={onChange} />)
    const input = screen.getByRole('combobox')
    fireEvent.focus(input)
    await screen.findByText('Tan Tock Seng Hospital')

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })

    await waitFor(() => expect(onChange).toHaveBeenCalledWith('Tan Tock Seng Hospital, 11 Jln Tan Tock Seng, Singapore 308433'))
  })
})
