import { Link, createFileRoute, getRouteApi, useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { formatDate, formatTimes } from '#/lib/date'
import { Check, ChevronDown, EyeOff, ListFilter, Plus } from 'lucide-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { OnboardingBar } from '#/components/Onboarding'
import { bandOp } from '#/server/fns'
import { useT } from '#/lib/i18n'
import { useCanEdit } from '#/lib/online'

const statuses = ['lead', 'option', 'confirmed', 'cancelled'] as const
type Status = (typeof statuses)[number]
const defaultStatuses: Status[] = ['option', 'confirmed']

/** The URL carries only what differs from the default view: upcoming, option + confirmed, mine, no hidden tags. */
type Search = { when?: 'past' | 'archived'; status?: string; who?: 'all'; tags?: string; show?: string }

const parseStatuses = (s: string | undefined): Status[] =>
  s === undefined ? defaultStatuses : statuses.filter((x) => s.split(',').includes(x))

const parseTags = (s: string | undefined) => (s ? s.split(',') : [])

type HiddenState = 'hidden' | 'shown' | 'filtered'

export const Route = createFileRoute('/$band/events/')({
  validateSearch: (search: Record<string, unknown>): Search => ({
    ...(search.when === 'past' || search.when === 'archived' ? { when: search.when } : {}),
    ...(typeof search.status === 'string' ? { status: search.status } : {}),
    ...(search.who === 'all' ? { who: 'all' as const } : {}),
    ...(typeof search.tags === 'string' && search.tags ? { tags: search.tags } : {}),
    ...(typeof search.show === 'string' && search.show ? { show: search.show } : {}),
  }),
  // Only `when` reaches the server; status, who, tags and shown hidden tags filter in the browser, so they work offline too.
  loaderDeps: ({ search }) => ({ when: search.when }),
  loader: ({ params, deps }) => bandOp('listEvents', params.band, { when: deps.when ?? 'upcoming' }),
  component: Events,
})

const bandRoute = getRouteApi('/$band')

function Events() {
  const all = Route.useLoaderData()
  const search = Route.useSearch()
  const when = search.when ?? 'upcoming'
  const band = bandRoute.useLoaderData()
  const hidden = band.hiddenEventTags
  // Archived ignores the filter.
  const events = useMemo(() => {
    const chosen = parseStatuses(search.status)
    // Any of the chosen tags.
    const tags = parseTags(search.tags)
    // Events with a hidden tag only when one of their hidden tags is shown, or filtered on:
    // picking "rehearsal" in Tags means you want the rehearsals.
    const shown = [...parseTags(search.show), ...tags]
    return when === 'archived'
      ? all
      : all.filter(
          (e) =>
            chosen.includes(e.bookingStatus) &&
            (search.who === 'all' || e.mine) &&
            (!e.tags.some((x) => hidden.includes(x)) || e.tags.some((x) => hidden.includes(x) && shown.includes(x))) &&
            (!tags.length || e.tags.some((x) => tags.includes(x))),
        )
  }, [all, when, search.status, search.who, search.tags, search.show, hidden])
  const filtered = search.when === 'past' || search.status !== undefined || search.who === 'all' || search.tags !== undefined || search.show !== undefined
  // Hidden tags the loaded list has, plus shown ones it lacks, so they can be hidden again. Like tags.
  const hiddenOptions = useMemo(
    () => hidden.filter((x) => all.some((e) => e.tags.includes(x)) || parseTags(search.show).includes(x)),
    [hidden, all, search.show],
  )
  // The loaded list's tags, plus chosen ones it lacks (say after switching to past), so they can be unticked.
  const tags = useMemo(
    () => [...new Set([...all.flatMap((e) => e.tags), ...parseTags(search.tags)])].sort(),
    [all, search.tags],
  )
  const canEdit = useCanEdit()
  const params = { band: band.slug }
  const router = useRouter()
  const t = useT()

  // Fetch the past list and the next few gigs with their setlists now, so the service worker has them offline.
  useEffect(() => {
    if (when !== 'upcoming') return
    router.preloadRoute({ to: '/$band/events', params: { band: band.slug }, search: { when: 'past' } }).catch(() => {})
    for (const e of events.slice(0, 3)) {
      const p = { band: band.slug, event: e.slug }
      router.preloadRoute({ to: '/$band/events/$event', params: p }).catch(() => {})
      router.preloadRoute({ to: '/$band/events/$event/show', params: p }).catch(() => {})
    }
  }, [events, when, band.slug, router])

  const empty = when === 'archived' ? t.events.noArchived : filtered ? t.events.noMatch : t.events.noUpcoming

  return (
    <>
      {when === 'upcoming' && <OnboardingBar />}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="mb-0">{when === 'archived' ? t.events.archivedList : t.events.title}</h1>
        <div className="flex gap-2">
          {when === 'archived' ? (
            <Button asChild variant="ghost" size="sm">
              <Link to="/$band/events" params={params}>
                {t.events.back}
              </Link>
            </Button>
          ) : (
            <Filter search={search} tags={tags} hidden={hiddenOptions} />
          )}
          {canEdit && when !== 'archived' && (
            <Button asChild size="sm">
              <Link to="/$band/events/new" params={params}>
                <Plus aria-hidden /> <span className="max-sm:sr-only">{t.events.add}</span>
              </Link>
            </Button>
          )}
        </div>
      </div>
      {events.length ? (
        <ul className="events divide-y rounded-xl border bg-card">
          {events.map((e) => (
            <li key={e.slug} className="relative flex items-center gap-4 px-4 py-3 hover:bg-muted/50 max-sm:flex-wrap max-sm:gap-y-0.5">
              {/* On mobile the wrapper dissolves: the date line spans the row, badges sit beside the title. */}
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 max-sm:contents sm:flex-row sm:items-center sm:gap-4">
              <span className="date shrink-0 text-sm text-muted-foreground tabular-nums max-sm:basis-full sm:w-32">
                <span className="whitespace-nowrap">{formatDate(e.date, t.intl)}</span>
                {/* One line on mobile (breaking only between date and time), the time under the date from sm up. */}
                {e.startTime && (
                  <>
                    {' '}
                    <span className="whitespace-nowrap sm:block sm:text-xs">
                      <span className="sm:hidden">· </span>
                      {formatTimes(e.startTime, e.endTime)}
                    </span>
                  </>
                )}
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <Link to="/$band/events/$event" params={{ ...params, event: e.slug }} className="truncate font-medium after:absolute after:inset-0">
                  {e.title}
                </Link>
              </span>
              </span>
              <span className="status flex shrink-0 gap-1">
                {e.tags
                  .filter((x) => hidden.includes(x))
                  .map((x) => (
                    <Badge key={x} variant="outline">
                      {x}
                    </Badge>
                  ))}
                <Badge variant={e.bookingStatus === 'confirmed' ? 'default' : e.bookingStatus === 'cancelled' ? 'destructive' : 'outline'}>{t.booking[e.bookingStatus]}</Badge>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          <p className="mb-0">{empty}</p>
          {when !== 'archived' && filtered && (
            <Link to="/$band/events" params={params} className="mt-2 inline-block underline">
              {t.events.resetFilter}
            </Link>
          )}
        </div>
      )}
    </>
  )
}

/** One menu for time, statuses, whose events and tags (hidden ones included); every change goes straight into the URL. */
function Filter({ search, tags, hidden }: { search: Search; tags: string[]; hidden: string[] }) {
  const t = useT()
  const navigate = useNavigate({ from: Route.fullPath })
  const set = (patch: Partial<Search>) => navigate({ search: (s) => ({ ...s, ...patch }), replace: true })
  const chosen = parseStatuses(search.status)
  const toggle = (s: Status, on: boolean) => {
    const next = statuses.filter((x) => (x === s ? on : chosen.includes(x)))
    const isDefault = next.join() === defaultStatuses.join()
    set({ status: isDefault ? undefined : next.join(',') })
  }
  const shown = parseTags(search.show)
  const chosenTags = parseTags(search.tags)
  // One list: the loaded tags plus hidden ones only the URL still has.
  const allTags = [...new Set([...tags, ...hidden])].sort()
  const toggleTag = (tag: string, on: boolean) => {
    const next = allTags.filter((x) => (x === tag ? on : chosenTags.includes(x)))
    set({ tags: next.length ? next.join(',') : undefined })
  }
  // A hidden tag cycles hidden (default) → shown in the list → filtered on (which shows it too) → hidden.
  const stateOf = (tag: string): HiddenState => (chosenTags.includes(tag) ? 'filtered' : shown.includes(tag) ? 'shown' : 'hidden')
  const cycle = (tag: string) => {
    const next = ({ hidden: 'shown', shown: 'filtered', filtered: 'hidden' } as const)[stateOf(tag)]
    const show = shown.filter((x) => x !== tag).concat(next === 'shown' ? [tag] : [])
    const chosen = chosenTags.filter((x) => x !== tag).concat(next === 'filtered' ? [tag] : [])
    set({ show: show.length ? show.join(',') : undefined, tags: chosen.length ? chosen.join(',') : undefined })
  }
  const changed = [search.when === 'past', search.status !== undefined, search.who === 'all', search.tags !== undefined, search.show !== undefined].filter(Boolean).length
  const keepOpen = (e: Event) => e.preventDefault()
  // Tags fold out inside the menu (no submenu: those are fiddly on phones). Open when some are chosen,
  // or when the band hides tags: folded, nothing would hint those events exist.
  const [tagsOpen, setTagsOpen] = useState(chosenTags.length > 0 || shown.length > 0 || hidden.length > 0)

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={changed ? `${t.events.filter} (${changed})` : t.events.filter}>
          <ListFilter aria-hidden /> <span className="max-sm:sr-only">{t.events.filter}</span>
          {changed > 0 && <Badge className="h-5 min-w-5 px-1 tabular-nums">{changed}</Badge>}
        </Button>
      </DropdownMenuTrigger>
      {/* Below the sticky site header (z-10), so scrolling slides the open menu under it. */}
      <DropdownMenuContent align="end" className="z-[5] w-48">
        <DropdownMenuRadioGroup value={search.when ?? 'upcoming'} onValueChange={(v) => set({ when: v === 'past' ? 'past' : undefined })}>
          <DropdownMenuRadioItem value="upcoming" onSelect={keepOpen}>{t.events.upcoming}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="past" onSelect={keepOpen}>{t.events.past}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {statuses.map((s) => (
          <DropdownMenuCheckboxItem key={s} checked={chosen.includes(s)} onCheckedChange={(on) => toggle(s, on)} onSelect={keepOpen}>
            {t.booking[s]}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={search.who ?? 'mine'} onValueChange={(v) => set({ who: v === 'all' ? 'all' : undefined })}>
          <DropdownMenuRadioItem value="mine" onSelect={keepOpen}>{t.events.mine}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="all" onSelect={keepOpen}>{t.events.everyone}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        {allTags.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              aria-expanded={tagsOpen}
              onSelect={(e) => {
                keepOpen(e)
                setTagsOpen((o) => !o)
              }}
            >
              {t.common.tags}
              {chosenTags.length + shown.length > 0 && ` (${chosenTags.length + shown.length})`}
              <ChevronDown aria-hidden className={`ml-auto transition-transform ${tagsOpen ? 'rotate-180' : ''}`} />
            </DropdownMenuItem>
            {tagsOpen &&
              allTags.map((tag) =>
                hidden.includes(tag) ? (
                  // Same look as a checkbox item, with a third state: the eye says "not in the list".
                  <DropdownMenuItem
                    key={tag}
                    className="relative pl-8"
                    aria-label={`${tag}: ${t.events.tagStates[stateOf(tag)]}`}
                    onSelect={(e) => {
                      keepOpen(e)
                      cycle(tag)
                    }}
                  >
                    <span aria-hidden className="absolute left-2 flex size-3.5 items-center justify-center">
                      {stateOf(tag) === 'hidden' && <EyeOff className="size-4 text-muted-foreground" />}
                      {/* text-current: a plain menu item mutes icons without a colour; this check matches the checkbox items. */}
                      {stateOf(tag) === 'filtered' && <Check className="size-4 text-current" />}
                    </span>
                    {tag}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuCheckboxItem key={tag} checked={chosenTags.includes(tag)} onCheckedChange={(on) => toggleTag(tag, on)} onSelect={keepOpen}>
                    {tag}
                  </DropdownMenuCheckboxItem>
                ),
              )}
          </>
        )}
        {changed > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => set({ when: undefined, status: undefined, who: undefined, tags: undefined, show: undefined })}>{t.events.resetFilter}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
