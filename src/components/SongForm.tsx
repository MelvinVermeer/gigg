import { useState } from 'react'
import { RadioGroup } from 'radix-ui'
import { Field, FormError } from '#/components/Field'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Textarea } from '#/components/ui/textarea'
import { formatDuration, parseDuration } from '#/lib/duration'
import type { SongFields } from '#/server/ops'
import { errorText, useT } from '#/lib/i18n'
import type { CustomField } from '#/lib/song-fields'

type Props = {
  initial?: Partial<SongFields> & { myNotes?: string | null }
  /** The band's active custom fields, one single-line input each. */
  customFields: CustomField[]
  /** Lets a submit button outside the form (form={id}) save it too */
  id?: string
  submitLabel: string
  /** `myNotes`: your own notes on the song, saved alongside (only you see them). */
  onSubmit: (fields: SongFields, myNotes: string) => Promise<void>
}

const num = (v: FormDataEntryValue | null) => (String(v ?? '').trim() ? Number(v) : null)

export function SongForm({ initial = {}, customFields, submitLabel, id, onSubmit }: Props) {
  const t = useT()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // One notes box, switching between the band's notes and your own; both are in the form and saved together.
  const [which, setWhich] = useState<'notes' | 'myNotes'>('notes')
  const [notes, setNotes] = useState({ notes: initial.notes ?? '', myNotes: initial.myNotes ?? '' })

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const durationSec = parseDuration(String(f.get('duration')))
    if (durationSec === undefined) return setError(t.songs.durationFormat)
    setBusy(true)
    setError('')
    try {
      await onSubmit({
        title: String(f.get('title')),
        durationSec,
        key: String(f.get('key')),
        bpm: num(f.get('bpm')),
        tuning: String(f.get('tuning')),
        notes: String(f.get('notes')),
        lyrics: String(f.get('lyrics')),
        // Tags are hidden for now (no use yet): keep what the song has.
        tags: initial.tags ?? [],
        custom: Object.fromEntries(customFields.map((cf) => [cf.id, String(f.get(`custom-${cf.id}`))])),
      }, String(f.get('myNotes')))
    } catch (err) {
      setError(errorText(t, err, t.common.savingFailed))
      setBusy(false)
    }
  }

  return (
    <form id={id} className="grid gap-5" onSubmit={submit}>
      <Field label={t.common.title}>
        <Input name="title" required maxLength={200} defaultValue={initial.title ?? ''} />
      </Field>
      <div className="grid grid-cols-3 gap-4">
        <Field label={t.common.duration}>
          <Input name="duration" placeholder="3:45" inputMode="numeric" defaultValue={formatDuration(initial.durationSec)} />
        </Field>
        <Field label={t.common.key}>
          <Input name="key" maxLength={12} placeholder="Am" defaultValue={initial.key ?? ''} />
        </Field>
        <Field label={t.common.bpm}>
          <Input name="bpm" type="number" min={20} max={400} defaultValue={initial.bpm ?? ''} />
        </Field>
      </div>
      <Field label={t.songs.tuningLong}>
        <Input name="tuning" maxLength={200} defaultValue={initial.tuning ?? ''} />
      </Field>
      {customFields.map((cf) => (
        <Field key={cf.id} label={cf.name}>
          <Input name={`custom-${cf.id}`} maxLength={100} defaultValue={initial.custom?.[cf.id] ?? ''} />
        </Field>
      ))}
      <div className="grid gap-2">
        {/* A segmented control (like show mode's lyrics / PDF switch); a dot marks the other one when it has text. */}
        <RadioGroup.Root
          value={which}
          onValueChange={(v) => setWhich(v as typeof which)}
          aria-label={t.common.notes}
          className="inline-flex w-fit rounded-lg bg-muted p-1"
        >
          {([['notes', t.common.bandNotes], ['myNotes', t.common.myNotes]] as const).map(([value, label]) => (
            <RadioGroup.Item
              key={value}
              value={value}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=checked]:bg-background data-[state=checked]:text-foreground data-[state=checked]:shadow-sm"
            >
              {label}
              {value !== which && notes[value].trim() && <span aria-hidden className="size-1.5 rounded-full bg-primary" />}
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
        {(['notes', 'myNotes'] as const).map((name) => (
          <Textarea
            key={name}
            name={name}
            className={name === which ? undefined : 'hidden'}
            aria-label={name === 'notes' ? t.common.bandNotes : t.common.myNotes}
            rows={5}
            maxLength={10_000}
            value={notes[name]}
            onChange={(e) => setNotes((n) => ({ ...n, [name]: e.target.value }))}
          />
        ))}
        {which === 'myNotes' && <p className="text-sm text-muted-foreground">{t.common.onlyYou}</p>}
      </div>
      <Field label={t.common.lyrics}>
        <Textarea name="lyrics" rows={14} maxLength={20_000} defaultValue={initial.lyrics ?? ''} />
      </Field>
      {/* Tags: hidden until there's a use for them (the form keeps the song's tags, see submit).
      <Field label={t.common.tags} hint={t.common.commaSeparated}>
        <Input name="tags" defaultValue={(initial.tags ?? []).join(', ')} />
      </Field> */}
      <FormError>{error}</FormError>
      <div>
        <Button type="submit" disabled={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
