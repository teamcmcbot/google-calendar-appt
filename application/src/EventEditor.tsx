import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { extractMockAppointment } from './mock-data'
import { localDateTime, timeFromDate, toDateKey } from './date-utils'
import { LocationAutocomplete } from './LocationAutocomplete'
import type { EventDraft, ExtractionResult, ExtractionState } from './types'

type Props = {
  initialDraft: EventDraft
  saving: boolean
  onClose(): void
  onSave(draft: EventDraft): Promise<void>
}

const fields = ['title', 'date', 'startTime', 'endTime', 'timeZone', 'location', 'description'] as const
const googleMapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? ''

const applyExtraction = (draft: EventDraft, result: ExtractionResult) => {
  const next = { ...draft }
  const changed: string[] = []
  const set = (field: typeof fields[number], value?: string) => {
    if (value && next[field] !== value) { Object.assign(next, { [field]: value }); changed.push(field) }
  }
  set('title', result.title)
  set('timeZone', result.timeZone)
  set('location', result.location)
  set('description', result.description)
  if (result.start) {
    const start = new Date(result.start)
    if (!Number.isNaN(start.getTime())) { set('date', toDateKey(start)); set('startTime', timeFromDate(start)) }
  }
  if (result.end) {
    const end = new Date(result.end)
    if (!Number.isNaN(end.getTime())) set('endTime', timeFromDate(end))
  } else if (result.start) {
    const start = new Date(result.start)
    if (!Number.isNaN(start.getTime())) set('endTime', timeFromDate(new Date(start.getTime() + 60 * 60 * 1000)))
  }
  return { next, changed }
}

export function EventEditor({ initialDraft, saving, onClose, onSave }: Props) {
  const [draft, setDraft] = useState(initialDraft)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [extraction, setExtraction] = useState<ExtractionState>({ status: 'idle' })
  const [preview, setPreview] = useState<string | null>(null)
  const [beforeExtraction, setBeforeExtraction] = useState<EventDraft | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => { abortRef.current?.abort() }, [])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const update = (field: keyof EventDraft, value: string | boolean) => {
    setDraft((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: '' }))
  }

  const onStartChange = (value: string) => {
    const oldDuration = localDateTime(draft.date, draft.endTime).getTime() - localDateTime(draft.date, draft.startTime).getTime()
    const next = { ...draft, startTime: value }
    if (oldDuration === 60 * 60 * 1000) next.endTime = timeFromDate(new Date(localDateTime(draft.date, value).getTime() + oldDuration))
    setDraft(next)
  }

  const validate = () => {
    const next: Record<string, string> = {}
    if (!draft.title.trim()) next.title = 'Add an event title.'
    if (!draft.date) next.date = 'Choose a date.'
    if (!draft.allDay && (!draft.startTime || !draft.endTime)) next.time = 'Choose a start and end time.'
    if (!draft.allDay && localDateTime(draft.date, draft.endTime) <= localDateTime(draft.date, draft.startTime)) next.endTime = 'End time must be after start time.'
    if (!draft.timeZone) next.timeZone = 'Choose a time zone.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (validate()) await onSave(draft)
  }

  const onImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) { setExtraction({ status: 'error', message: 'Choose a JPEG, PNG, or WebP image.' }); return }
    if (file.size > 10 * 1024 * 1024) { setExtraction({ status: 'error', message: 'Choose an image smaller than 10 MB.' }); return }
    abortRef.current?.abort()
    if (preview) URL.revokeObjectURL(preview)
    setPreview(URL.createObjectURL(file))
    setBeforeExtraction(draft)
    setExtraction({ status: 'loading' })
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const result = await extractMockAppointment(file, controller.signal)
      const applied = applyExtraction(draft, result)
      setDraft(applied.next)
      setExtraction({ status: 'success', result, changedFields: applied.changed })
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setExtraction({ status: 'error', message: (error as Error).message })
    }
  }

  const close = () => {
    const dirty = JSON.stringify(draft) !== JSON.stringify(initialDraft)
    if (!dirty || window.confirm('Discard your unsaved changes?')) onClose()
  }

  const isRecurring = Boolean(draft.recurringEventId)

  return (
    <div className="editor-backdrop" role="presentation">
      <section className="event-editor" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <header className="editor-header">
          <div><span className="eyebrow">{draft.source === 'new' ? 'New appointment' : 'Calendar event'}</span><h2 id="editor-title">{draft.source === 'new' ? 'Add event' : 'Edit event'}</h2></div>
          <button type="button" className="icon-button" onClick={close} aria-label="Close editor">×</button>
        </header>

        <form onSubmit={submit}>
          {isRecurring && <div className="notice warning">Recurring events are read-only in this MVP. Edit the series in Google Calendar.</div>}

          <section className="image-panel">
            <div><h3>Fill from a screenshot</h3><p>Choose an appointment image. Mock extraction starts immediately.</p></div>
            <label className="upload-button">{preview ? 'Replace image' : 'Choose image'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={onImage} /></label>
            {preview && <img className="image-preview" src={preview} alt="Selected appointment screenshot" />}
            {extraction.status === 'loading' && <div className="extraction-status" role="status"><span className="spinner" />Reading appointment details…</div>}
            {extraction.status === 'error' && <div className="notice error" role="alert">{extraction.message}</div>}
            {extraction.status === 'success' && (
              <div className="notice success" role="status">
                <strong>Draft updated.</strong> {extraction.changedFields.length ? `Changed ${extraction.changedFields.join(', ')}.` : 'No new fields were found.'}
                {extraction.result.warnings?.map((warning) => <span key={warning}>{warning}</span>)}
                {beforeExtraction && <button type="button" className="text-button" onClick={() => { setDraft(beforeExtraction); setBeforeExtraction(null) }}>Undo extracted values</button>}
              </div>
            )}
          </section>

          <div className="form-fields">
            <label className="field full"><span>Title</span><input autoFocus value={draft.title} onChange={(e) => update('title', e.target.value)} placeholder="Appointment title" aria-invalid={Boolean(errors.title)} />{errors.title && <small>{errors.title}</small>}</label>
            <label className="check-field full"><input type="checkbox" checked={draft.allDay} onChange={(e) => update('allDay', e.target.checked)} />All-day event</label>
            <label className="field"><span>Date</span><input type="date" value={draft.date} onChange={(e) => update('date', e.target.value)} />{errors.date && <small>{errors.date}</small>}</label>
            {!draft.allDay && <>
              <label className="field"><span>Starts</span><input type="time" value={draft.startTime} onChange={(e) => onStartChange(e.target.value)} /></label>
              <label className="field"><span>Ends</span><input type="time" value={draft.endTime} onChange={(e) => update('endTime', e.target.value)} />{errors.endTime && <small>{errors.endTime}</small>}</label>
            </>}
            <label className="field full"><span>Time zone</span><input value={draft.timeZone} readOnly aria-describedby="timezone-help" /><small id="timezone-help" className="field-help">Detected from this device</small>{errors.timeZone && <small>{errors.timeZone}</small>}</label>
            <div className="field full">
              <label htmlFor="event-location">Location</label>
              <LocationAutocomplete apiKey={googleMapsApiKey} id="event-location" value={draft.location} onChange={(value) => update('location', value)} placeholder="Clinic, building, or address" />
              {googleMapsApiKey && <small className="field-help">Start typing 3 characters to search Singapore</small>}
            </div>
            <label className="field full"><span>Description</span><textarea rows={4} value={draft.description} onChange={(e) => update('description', e.target.value)} placeholder="Notes, instructions, or reference number" /></label>
          </div>

          <footer className="editor-actions">
            <button type="button" className="secondary-button" onClick={close}>Cancel</button>
            <button type="submit" className="primary-button" disabled={saving || isRecurring}>{saving ? 'Saving…' : draft.source === 'new' ? 'Create event' : 'Save changes'}</button>
          </footer>
        </form>
      </section>
    </div>
  )
}
