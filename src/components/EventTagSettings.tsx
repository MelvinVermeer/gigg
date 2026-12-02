import { useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '#/components/ui/card'
import { Checkbox } from '#/components/ui/checkbox'
import { bandOp } from '#/server/fns'
import { errorText, useT } from '#/lib/i18n'

/** Every tag on the band's events, each with "hide from the events list" (band-wide). Members tick, readers see. */
export function EventTagsCard({ band, tags, hidden, canEdit }: { band: { slug: string }; tags: string[]; hidden: string[]; canEdit: boolean }) {
  const t = useT()
  const s = t.settings
  const router = useRouter()
  const [error, setError] = useState('')

  async function toggle(tag: string, on: boolean) {
    setError('')
    try {
      await bandOp('setTagHidden', band.slug, { tag, hidden: on })
      await router.invalidate()
    } catch (err) {
      setError(errorText(t, err, s.couldNotSave))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {s.events}
        </CardTitle>
        <CardDescription>{s.eventTagsIntro}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {tags.length ? (
          <ul aria-label={t.common.tags} className="divide-y rounded-lg border">
            <li className="flex items-center gap-2 px-3 py-1.5 text-xs text-muted-foreground">
              <span className="flex-1">{t.common.tags}</span>
              <span>{s.hideTag}</span>
            </li>
            {tags.map((tag) => (
              <li key={tag} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="flex-1 [overflow-wrap:anywhere]">{tag}</span>
                <Checkbox className="mr-6" checked={hidden.includes(tag)} disabled={!canEdit} aria-label={s.hideTagLabel(tag)} onCheckedChange={(on) => toggle(tag, on === true)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{s.noEventTags}</p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
