import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createNewDraft } from './date-utils'
import { EventEditor } from './EventEditor'

describe('EventEditor mock extraction', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:mock-preview')
    URL.revokeObjectURL = vi.fn()
  })

  it('finishes extraction and applies the mocked JSON response', async () => {
    const { container } = render(
      <EventEditor
        initialDraft={createNewDraft('family', new Date(2026, 6, 12, 14, 0))}
        saving={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    )

    const input = container.querySelector<HTMLInputElement>('input[type="file"]')
    expect(input).not.toBeNull()

    const image = new File(['appointment'], 'appointment.png', { type: 'image/png' })
    fireEvent.change(input!, { target: { files: [image] } })

    expect(screen.getByText('Reading appointment details…')).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('Draft updated.')).toBeInTheDocument()
    }, { timeout: 2000 })

    expect(screen.getByLabelText('Title')).not.toHaveValue('')
    expect(screen.queryByText('Reading appointment details…')).not.toBeInTheDocument()
  })
})
