import { useRouter } from '@tanstack/react-router'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Field } from '#/components/Field'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { formatDate } from '#/lib/date'
import { errorText, useT } from '#/lib/i18n'
import { removeHoliday, saveHoliday } from '#/server/fns'

type Holiday = { id: string; startsOn: string; endsOn: string; note: string | null }

/** Settings → You → Holidays: your upcoming holidays (account-wide), add and delete. Online only. */
export function HolidaySettings({ holidays }: { holidays: Holiday[] }) {
  const t = useT()
  const router = useRouter()
  const [from, setFrom] = useState('')
  const [error, setError] = useState('')
  // The browser's today: past days can't be picked (the server checks too).
  const today = new Date().toLocaleDateString('sv')
  const dates = (h: Holiday) =>
    h.startsOn === h.endsOn ? formatDate(h.startsOn, t.intl) : `${formatDate(h.startsOn, t.intl)} – ${formatDate(h.endsOn, t.intl)}`

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    setError('')
    try {
      await saveHoliday({ data: { startsOn: String(data.get('startsOn')), endsOn: String(data.get('endsOn')), note: String(data.get('note')) } })
      form.reset()
      setFrom('')
      await router.invalidate()
    } catch (err) {
      setError(errorText(t, err, t.settings.couldNotSave))
    }
  }

  async function remove(id: string) {
    setError('')
    try {
      await removeHoliday({ data: { id } })
      await router.invalidate()
    } catch (err) {
      setError(errorText(t, err, t.common.somethingWrong))
    }
  }

  return (
    <div className="grid gap-3">
      <h3 className="mb-0 text-sm font-medium">{t.settings.holidays}</h3>
      <p className="text-sm text-muted-foreground">{t.settings.holidaysIntro}</p>
      {holidays.length ? (
        <ul aria-label={t.settings.holidays} className="divide-y rounded-lg border">
          {holidays.map((h) => (
            <li key={h.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                {dates(h)}
                {h.note && <span className="text-muted-foreground"> · {h.note}</span>}
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={t.settings.deleteHoliday(dates(h))} onClick={() => remove(h.id)}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t.settings.noHolidays}</p>
      )}
      <form onSubmit={add} onChange={() => setError('')} className="flex flex-wrap items-end gap-2">
        <Field label={t.settings.holidayFrom}>
          <Input name="startsOn" type="date" required min={today} value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={t.settings.holidayTo}>
          <Input name="endsOn" type="date" required min={from || today} />
        </Field>
        <Field label={t.settings.holidayNote} className="min-w-40 flex-1">
          <Input name="note" maxLength={100} placeholder={t.settings.holidayNotePlaceholder} />
        </Field>
        <Button type="submit" variant="outline">
          <Plus aria-hidden /> {t.settings.addHoliday}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
