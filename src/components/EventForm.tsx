import { Plus, X } from 'lucide-react'
import { Link, getRouteApi, useParams } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Combobox } from '#/components/Combobox'
import { Participants } from '#/components/Participants'
import { Field, FormError } from '#/components/Field'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { NativeSelect, NativeSelectOption } from '#/components/ui/native-select'
import { Textarea } from '#/components/ui/textarea'
import { withLabels } from '#/lib/labels'
import type { EventFields } from '#/server/ops'
import { askAvailability, bandOp } from '#/server/fns'
import { errorText, useT } from '#/lib/i18n'

type Venue = { id: string; name: string; address: string | null }
type Contact = { id: string; name: string; email: string | null; phone: string | null }

export type EventFormData = {
  venues: Venue[]
  contacts: Contact[]
  lastContactsByVenue: Record<string, string[]>
  /** Non-cancelled, non-archived events, for the same-date warning */
  events: { slug: string; title: string; date: string; bookingStatus: NonNullable<EventFields['bookingStatus']> }[]
  /** Band members and readers, to put on the event */
  people: { id: string; name: string; email: string; role: string; core?: boolean }[]
  /** Every tag on the band's events, for suggestions */
  tags: string[]
}

type Initial = Partial<Omit<EventFields, 'venue' | 'contacts' | 'people'>> & {
  /** In edit: the event itself, left out of the same-date warning */
  slug?: string
  venueId?: string | null
  contacts?: { id: string; name: string }[]
}

type Props = {
  data: EventFormData
  initial?: Initial
  submitLabel: string
  /** Lets a submit button outside the form (form={id}) save it too */
  id?: string
  /** Show the Participants field (creating only: an existing event manages them on its page). */
  withParticipants?: boolean
  /** In edit: the event's participants (user ids), for the other-band warning. */
  participants?: string[]
  /** Save the event; returns its slug. */
  onSubmit: (fields: EventFields) => Promise<string>
  /** After saving (and asking availability, if wanted). */
  onSaved: (slug: string) => Promise<unknown>
}


/** A picked contact: existing (id) or new (typed name plus optional details). */
type Picked = { key: string; id?: string; name: string; email?: string; phone?: string }

const bookingStatuses = ['lead', 'option', 'confirmed', 'cancelled'] as const
const paymentStatuses = ['open', 'invoiced', 'paid', 'free'] as const

let nextKey = 0

const bandRoute = getRouteApi('/$band')

const matches = (label: string, text: string) => label.toLowerCase().includes(text.trim().toLowerCase())

export function EventForm({ data, initial = {}, submitLabel, id, withParticipants, participants = [], onSubmit, onSaved }: Props) {
  const t = useT()
  const { band } = useParams({ strict: false }) as { band: string }
  const venues = useMemo(() => withLabels(data.venues, (v) => v.name, (v) => v.address), [data.venues])
  const contacts = useMemo(() => withLabels(data.contacts, (c) => c.name, (c) => c.email ?? c.phone), [data.contacts])
  const contactById = (id: string) => contacts.find((c) => c.id === id)!

  const [venueText, setVenueText] = useState(venues.find((v) => v.id === initial.venueId)?.label ?? '')
  const [venueAddress, setVenueAddress] = useState('')
  const [picked, setPicked] = useState<Picked[]>(() =>
    (initial.contacts ?? []).map((c) => ({ key: c.id, id: c.id, name: contacts.find((x) => x.id === c.id)?.label ?? c.name })),
  )
  const [contactText, setContactText] = useState('')
  // After the first contact the search hides behind a + button; most events have one.
  const [addingContact, setAddingContact] = useState(false)
  const showContactSearch = picked.length === 0 || addingContact
  const [date, setDate] = useState(initial.date ?? '')
  const sameDate = data.events.filter((e) => e.date === date && e.slug !== initial.slug)
  const [startTime, setStartTime] = useState(initial.startTime?.slice(0, 5) ?? '')
  const [endTime, setEndTime] = useState(initial.endTime?.slice(0, 5) ?? '')
  // Core people start ticked on a new event.
  const [people, setPeople] = useState(() => new Set(withParticipants ? data.people.filter((p) => p.core).map((p) => p.id) : []))
  // Band people with an event in another band, or on holiday, on this date. Offline they just stay empty.
  const [busyIds, setBusyIds] = useState<{ elsewhere: string[]; away: string[] }>({ elsewhere: [], away: [] })
  const { elsewhere, away } = busyIds
  useEffect(() => {
    setBusyIds({ elsewhere: [], away: [] })
    if (!date) return
    let live = true
    bandOp('getBusyElsewhere', band, { date }).then((ids) => live && setBusyIds(ids), () => {})
    return () => void (live = false)
  }, [band, date])
  const onEvent = withParticipants ? people : new Set(participants)
  const namesIn = (ids: string[]) => data.people.filter((p) => onEvent.has(p.id) && ids.includes(p.id)).map((p) => p.name || p.email)
  const busyNames = namesIn(elsewhere)
  const awayNames = namesIn(away)
  const busyNote = (busyNames.length > 0 || awayNames.length > 0) && (
    <div role="status" className={`${withParticipants ? '' : '-mt-3 '}grid gap-1 text-sm text-amber-700 dark:text-amber-400`}>
      {busyNames.length > 0 && <p>{t.eventForm.busyElsewhere(busyNames)}</p>}
      {awayNames.length > 0 && <p>{t.eventForm.away(awayNames)}</p>}
    </div>
  )
  const [tags, setTags] = useState(initial.tags ?? [])
  const [tagText, setTagText] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const askButton = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const venue = venues.find((v) => v.label === venueText.trim())
  const isNewVenue = !venue && venueText.trim() !== ''
  const suggested = (venue ? (data.lastContactsByVenue[venue.id] ?? []) : []).filter(
    (id) => !picked.some((p) => p.id === id),
  )

  function addContact(c: (typeof contacts)[number]) {
    setPicked((p) => (p.some((x) => x.id === c.id) ? p : [...p, { key: c.id, id: c.id, name: c.label }]))
    setContactText('')
    setAddingContact(false)
  }

  function addNewContact(text: string) {
    setPicked((p) => [...p, { key: `new${nextKey++}`, name: text.trim() }])
    setContactText('')
    setAddingContact(false)
  }

  // Lowercase, like the server stores them.
  const addTags = (...texts: string[]) => {
    const next = texts.map((x) => x.trim().toLowerCase()).filter(Boolean)
    setTags((ts) => [...new Set([...ts, ...next])])
    setTagText('')
  }
  /** Typing a comma adds what came before it. */
  const typeTag = (v: string) => {
    if (!v.includes(',')) return setTagText(v)
    const parts = v.split(',')
    addTags(...parts.slice(0, -1))
    setTagText(parts.at(-1)!)
  }
  const tagQuery = tagText.trim().toLowerCase()
  // Tags that keep this event off the events list: say so, or people look for it there after saving.
  const { hiddenEventTags } = bandRoute.useLoaderData()
  const hiddenOn = [...new Set([...tags, tagQuery])].filter((x) => hiddenEventTags.includes(x))

  const update = (key: string, patch: Partial<Picked>) =>
    setPicked((p) => p.map((c) => (c.key === key ? { ...c, ...patch } : c)))

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    // "Ask availability" (participants dialog) saves the form, then asks every participant.
    const askAll = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('name') === 'ask'
    setBusy(true)
    setError('')
    let slug: string
    try {
      slug = await onSubmit({
        title: String(f.get('title')),
        date: String(f.get('date')),
        startTime,
        endTime,
        venue: venue ? { id: venue.id } : isNewVenue ? { name: venueText.trim(), address: venueAddress } : null,
        contacts: picked.map((c) => (c.id ? { id: c.id } : { name: c.name, email: c.email, phone: c.phone })),
        people: withParticipants ? [...people] : undefined,
        bookingStatus: f.get('bookingStatus') as EventFields['bookingStatus'],
        paymentStatus: f.get('paymentStatus') as EventFields['paymentStatus'],
        fee: String(f.get('fee')),
        notes: String(f.get('notes')),
        // A tag typed but not added yet still counts.
        tags: [...new Set([...tags, tagQuery].filter(Boolean))],
      })
    } catch (err) {
      setError(errorText(t, err, t.common.savingFailed))
      setBusy(false)
      return
    }
    if (askAll)
      try {
        await askAvailability({ data: { band, event: slug } })
      } catch {
        // The event is saved; the event page shows who wasn't asked, with Ask next to them.
      }
    await onSaved(slug)
  }

  return (
    <form ref={form} id={id} className="grid gap-5" onSubmit={submit}>
      <Field label={t.common.title}>
        <Input name="title" required maxLength={200} defaultValue={initial.title ?? ''} />
      </Field>
      <Field label={t.common.date}>
        <Input name="date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      {sameDate.length > 0 && (
        <p role="status" className="-mt-3 text-sm text-amber-700 dark:text-amber-400">
          {t.eventForm.sameDate}{' '}
          {sameDate.map((e, i) => (
            <span key={e.slug}>
              {i > 0 && ', '}
              <Link to="/$band/events/$event" params={{ band, event: e.slug }} className="underline">
                {e.title}
              </Link>{' '}
              ({t.booking[e.bookingStatus].toLowerCase()})
            </span>
          ))}
        </p>
      )}
      {!withParticipants && busyNote}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.eventForm.start} hint={t.common.optional}>
          <Input name="startTime" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required={!!endTime} />
        </Field>
        <Field label={t.eventForm.end} hint={startTime && endTime && endTime < startTime ? t.eventForm.nextDay : t.common.optional}>
          <Input name="endTime" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
        </Field>
      </div>

      {/* Not a Field: the combobox names its own input (cmdk sets the id). */}
      <div className="grid gap-2">
        <Label>{t.common.venue}</Label>
        <Combobox
          label={t.common.venue}
          value={venueText}
          onValueChange={setVenueText}
          placeholder={t.eventForm.venuePlaceholder}
          options={[
            ...venues.filter((v) => matches(v.label, venueText)).map((v) => ({ value: v.id, label: v.label, onSelect: () => setVenueText(v.label) })),
            ...(venue || !venueText.trim() ? [] : [{ value: '+', label: <><Plus aria-hidden /> {t.eventForm.newVenue(venueText.trim())}</>, onSelect: () => {} }]),
          ]}
        />
      </div>
      {isNewVenue && (
        <Field label={t.eventForm.newVenueAddress} hint={t.common.optional} className="border-l-2 pl-4">
          <Input value={venueAddress} onChange={(e) => setVenueAddress(e.target.value)} maxLength={500} />
        </Field>
      )}

      <div className="grid gap-2">
        <div className="flex items-center gap-2">
          <Label>{picked.length > 1 ? t.common.contacts : t.history.entityTitle.contact}</Label>
          {!showContactSearch && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="ml-auto"
              aria-label={t.eventForm.addContact}
              onClick={() => setAddingContact(true)}
            >
              <Plus />
            </Button>
          )}
        </div>
        {suggested.length > 0 && (
          <p className="suggestion flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {t.eventForm.lastTimeAt(venue!.name, suggested.map((id) => contactById(id).label).join(', '))}{' '}
            <Button type="button" size="xs" variant="secondary" onClick={() => suggested.forEach((id) => addContact(contactById(id)))}>
              {t.common.add}
            </Button>
          </p>
        )}
        {picked.length > 0 && (
          <ul className="grid gap-2">
            {picked.map((c) => (
              <li key={c.key} className="grid gap-2">
                <span className="flex items-center gap-2">
                  <span className="font-medium">{c.name}</span>
                  {!c.id && <Badge variant="secondary">{t.eventForm.new}</Badge>}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="ml-auto"
                    aria-label={t.eventForm.removeContact(c.name)}
                    onClick={() => setPicked((p) => p.filter((x) => x.key !== c.key))}
                  >
                    <X />
                  </Button>
                </span>
                {!c.id && (
                  <span className="grid gap-2 border-l-2 pl-4 sm:grid-cols-2">
                    <Input
                      aria-label={t.eventForm.phoneFor(c.name)}
                      placeholder={t.eventForm.phoneOptional}
                      type="tel"
                      value={c.phone ?? ''}
                      onChange={(e) => update(c.key, { phone: e.target.value })}
                    />
                    <Input
                      aria-label={t.eventForm.emailFor(c.name)}
                      placeholder={t.eventForm.emailOptional}
                      type="email"
                      value={c.email ?? ''}
                      onChange={(e) => update(c.key, { email: e.target.value })}
                    />
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {showContactSearch && (
          // An empty search hides again on Escape or leaving it; typed text keeps it open.
          <div
            onBlur={() => !contactText.trim() && setAddingContact(false)}
            onKeyDown={(e) => e.key === 'Escape' && !contactText.trim() && setAddingContact(false)}
          >
            <Combobox
              label={t.eventForm.addContact}
              autoFocus={addingContact}
              value={contactText}
              onValueChange={setContactText}
              placeholder={t.eventForm.contactPlaceholder}
              options={[
                ...contacts
                  .filter((c) => !picked.some((p) => p.id === c.id) && matches(c.label, contactText))
                  .map((c) => ({ value: c.id, label: c.label, onSelect: () => addContact(c) })),
                ...(contacts.some((c) => c.label.toLowerCase() === contactText.trim().toLowerCase())
                  ? []
                  : [{ value: '+', label: <><Plus aria-hidden /> {t.eventForm.newContact(contactText.trim())}</>, onSelect: () => addNewContact(contactText) }]),
              ]}
            />
          </div>
        )}
      </div>

      {withParticipants && (
        <div className="grid gap-2">
          <Label>{t.participants.title}</Label>
          <div>
            <Participants
              people={data.people}
              chosen={people}
              elsewhere={elsewhere}
              away={away}
              canEdit
              onChange={async (ids, on) =>
                setPeople((s) => new Set(on ? [...s, ...ids] : [...s].filter((id) => !ids.includes(id))))
              }
              // Submit once the dialog has closed, so the browser can point at a missing title or date.
              onAskAll={async () => void setTimeout(() => form.current?.requestSubmit(askButton.current))}
            />
          </div>
          {busyNote}
          <button ref={askButton} type="submit" name="ask" hidden />
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <Field label={t.events.booking}>
          <NativeSelect name="bookingStatus" defaultValue={initial.bookingStatus ?? 'option'} className="w-full">
            {bookingStatuses.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {t.booking[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t.events.payment}>
          <NativeSelect name="paymentStatus" defaultValue={initial.paymentStatus ?? 'open'} className="w-full">
            {paymentStatuses.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {t.payment[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Field label={t.events.fee} hint={t.common.optional}>
        <Input name="fee" maxLength={200} placeholder={t.eventForm.feePlaceholder} defaultValue={initial.fee ?? ''} />
      </Field>
      <div className="grid gap-2">
        <Label>{t.common.tags}</Label>
        {tags.length > 0 && (
          <ul className="tags flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <li key={tag}>
                <Badge variant="secondary" className="gap-0.5 pr-0.5">
                  {tag}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="size-4"
                    aria-label={t.eventForm.removeTag(tag)}
                    onClick={() => setTags((ts) => ts.filter((x) => x !== tag))}
                  >
                    <X />
                  </Button>
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <Combobox
          label={t.eventForm.addTag}
          value={tagText}
          onValueChange={typeTag}
          placeholder={t.eventForm.tagPlaceholder}
          options={[
            ...data.tags
              .filter((x) => !tags.includes(x) && x.includes(tagQuery))
              .map((x) => ({ value: x, label: x, onSelect: () => addTags(x) })),
            ...(data.tags.includes(tagQuery) || tags.includes(tagQuery)
              ? []
              : [{ value: '+', label: <><Plus aria-hidden /> {t.eventForm.newTag(tagQuery)}</>, onSelect: () => addTags(tagQuery) }]),
          ]}
        />
        {hiddenOn.length > 0 && (
          <p role="status" className="text-sm text-muted-foreground">
            {t.eventForm.hiddenTags(hiddenOn.join(', '))}
          </p>
        )}
      </div>
      <Field label={t.common.notes} hint={t.eventForm.notesHint}>
        <Textarea name="notes" rows={6} maxLength={10_000} defaultValue={initial.notes ?? ''} />
      </Field>
      <FormError>{error}</FormError>
      <div>
        <Button type="submit" disabled={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}

