import { useEffect, useRef, useState } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, FileText, Mic, X } from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import { Markdown } from '#/components/Markdown'
import { SongSheet, loadPdfjs } from '#/components/SongSheet'
import { Button } from '#/components/ui/button'
import { cacheFile } from '#/lib/sheet-cache'
import { isPdf } from '#/lib/show-files'
import type { Sheet } from '#/lib/show-files'
import { pdfStep } from '#/lib/show-nav'
import { small, stageFontMm } from '#/lib/stage'
import { useT } from '#/lib/i18n'
import { inlineText, useShownFields } from '#/lib/song-fields'
import type { SongValues } from '#/lib/song-fields'

type Set = { name: string; songs: (SongValues & { id?: string; lyrics?: string | null })[] }

/** The link back to the setlist, styled by the view; the route supplies where it goes. */
type Back = (props: { className?: string; 'aria-label'?: string; children: ReactNode }) => ReactElement

/** Keep the screen on while show mode is open (re-requested after the tab was hidden). */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    const request = () => {
      if (document.visibilityState === 'visible')
        navigator.wakeLock?.request('screen').then((l) => (lock = l), () => {})
    }
    request()
    document.addEventListener('visibilitychange', request)
    return () => {
      document.removeEventListener('visibilitychange', request)
      lock?.release()
    }
  }, [])
}

const keys: Record<string, 1 | -1> = { ArrowRight: 1, PageDown: 1, ' ': 1, ArrowLeft: -1, PageUp: -1 }

/** Lyrics mode shows lyrics or the songs' PDFs; remembered per device. */
const VIEW = 'show-view'
type View = 'lyrics' | 'pdf'

function useView() {
  const [view, setView] = useState<View>('lyrics')
  // After mount: there's no localStorage on the server.
  useEffect(() => {
    try {
      if (localStorage.getItem(VIEW) === 'pdf') setView('pdf')
    } catch {}
  }, [])
  const pick = (next: View) => {
    setView(next)
    try {
      localStorage.setItem(VIEW, next)
    } catch {}
  }
  return [view, pick] as const
}

/** Download every sheet on the setlist in the background, so the PDF view works offline. */
function usePrefetch(sheets: Sheet[]) {
  const ids = sheets.map((s) => s.id)
  const key = ids.join(',')
  const hasPdf = sheets.some(isPdf)
  const [done, setDone] = useState(0)
  useEffect(() => {
    let alive = true
    setDone(0)
    ;(async () => {
      if (hasPdf) await loadPdfjs().catch(() => {}) // the renderer has to be there offline too
      let n = 0
      for (const id of ids) {
        if (!alive) return
        await cacheFile(id).then(() => alive && setDone(++n), () => {})
      }
    })()
    return () => {
      alive = false
    }
  }, [key])
  return { done, total: ids.length }
}

/**
 * One set per screen, songs in big type sized to fit. Swiping is native horizontal scroll with
 * snapping; the ‹ › buttons and arrow / page keys (Bluetooth page-turner pedals) go to the next set.
 * Lyrics mode: one song per screen, with its lyrics or (switch) its PDF / image.
 */
export function ShowMode({ title, sets, back, lyrics = false, sheets = {} }: { title: string; sets: Set[]; back: Back; lyrics?: boolean; sheets?: Record<string, Sheet[]> }) {
  const track = useRef<HTMLDivElement>(null)
  const t = useT()
  const { cols } = useShownFields('show')
  const notes = cols.includes('notes')
  // Lyrics mode: one song per screen, straight across sets.
  const songs = sets.flatMap((set) => set.songs.map((song, j) => ({ set, song, j, sheets: (song.id && sheets[song.id]) || [] })))
  const pages = lyrics ? songs.length : sets.length
  const [page, setPage] = useState(0)
  const [view, pickView] = useView()
  const pdf = lyrics && view === 'pdf'
  // Another file than the first, per song; for this session only.
  const [picked, setPicked] = useState<Record<string, string>>({})
  const setSheets = lyrics ? [...new Map(songs.flatMap((s) => s.sheets).map((f) => [f.id, f])).values()] : []
  const prefetch = usePrefetch(setSheets)
  const cur = lyrics ? songs[page] : undefined
  const position = lyrics
    ? cur && `${cur.set.name} · ${cur.j + 1}/${cur.set.songs.length}`
    : sets[page] && `${sets[page].name} · ${page + 1}/${sets.length}`
  useWakeLock()
  // The key handler is added once, so it reads the view through a ref.
  const pdfRef = useRef(pdf)
  pdfRef.current = pdf
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Space on a focused button already presses it.
      if (!(e.key in keys) || (e.key === ' ' && e.target instanceof HTMLButtonElement)) return
      e.preventDefault()
      // Pedals send arrow keys: after tapping the lyrics / PDF switch they should still turn pages, not flip the switch.
      if (e.target instanceof Element && e.target.closest('[role=radiogroup]')) e.stopPropagation()
      press(keys[e.key])
    }
    // Capture: before the switch's own arrow-key handling.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Instant, not smooth: a second press mid-animation would get lost to snapping.
  const step = (by: number) => track.current?.scrollBy({ left: by * track.current.clientWidth })

  /** Pedals / keys. In PDF view they page down through the song first (lib/show-nav.ts). */
  const press = (by: 1 | -1) => {
    const el = track.current
    if (!el || !pdfRef.current) return step(by)
    const i = Math.round(el.scrollLeft / el.clientWidth)
    const song = el.children[i] as HTMLElement | undefined
    if (!song) return step(by)
    const move = pdfStep(by, { top: song.scrollTop, height: song.scrollHeight, view: song.clientHeight })
    if ('scrollTo' in move) return song.scrollTo({ top: move.scrollTo })
    const next = el.children[i + move.song] as HTMLElement | undefined
    if (!next) return
    next.scrollTop = move.song > 0 ? 0 : next.scrollHeight // previous song opens at its bottom
    step(move.song)
  }

  return (
    <div className="show fixed inset-0 z-50 flex flex-col bg-background text-foreground">
      <div className="show-bar flex items-center gap-2 border-b px-2 py-1.5">
        <Button asChild variant="ghost" size="icon-lg">
          {back({ 'aria-label': t.setlist.closeShow, children: <X className="size-6" /> })}
        </Button>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{title}</span>
        {prefetch.done < prefetch.total && (
          <span className="shrink-0 text-sm whitespace-nowrap text-muted-foreground">{t.setlist.sheetsLoading(prefetch.done, prefetch.total)}</span>
        )}
        {position && <span className="shrink-0 font-semibold whitespace-nowrap">{position}</span>}
        {lyrics && (
          // A segmented control (like the theme picker in settings): still a radio group for keyboard and screen readers.
          <RadioGroup.Root
            value={view}
            onValueChange={(v) => pickView(v as View)}
            aria-label={t.setlist.view}
            className="inline-flex shrink-0 rounded-lg bg-muted p-1"
          >
            {([['lyrics', Mic, t.common.lyrics], ['pdf', FileText, t.setlist.pdf]] as const).map(([value, Icon, label]) => (
              <RadioGroup.Item
                key={value}
                value={value}
                className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=checked]:bg-background data-[state=checked]:text-foreground data-[state=checked]:shadow-sm"
              >
                <Icon aria-hidden className="size-4" />
                <span className="max-sm:sr-only">{label}</span>
              </RadioGroup.Item>
            ))}
          </RadioGroup.Root>
        )}
        {pages > 1 && (
          <>
            <Button variant="ghost" size="icon-lg" aria-label={lyrics ? t.setlist.previousSong : t.setlist.previousSet} onClick={() => step(-1)}>
              <ChevronLeft className="size-7" />
            </Button>
            <Button variant="ghost" size="icon-lg" aria-label={lyrics ? t.setlist.nextSong : t.setlist.nextSet} onClick={() => step(1)}>
              <ChevronRight className="size-7" />
            </Button>
          </>
        )}
      </div>
      {pages === 0 ? (
        <p className="p-6 text-muted-foreground">{t.common.noSetlistYet}</p>
      ) : (
        <div className="show-track flex flex-1 snap-x snap-mandatory overflow-x-auto outline-none" ref={track}
          onScroll={(e) => setPage(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          aria-label={lyrics ? t.setlist.songs : t.setlist.sets}>
          {lyrics
            ? songs.map(({ song, sheets: files }, i) => {
                const sheet = files.find((f) => f.id === picked[song.id ?? '']) ?? files[0]
                const lyricsText = song.lyrics && <Markdown className="lyrics mt-4 text-2xl leading-snug">{song.lyrics}</Markdown>
                return (
                  <article key={i} className={`show-set flex-[0_0_100%] snap-start snap-always overflow-y-auto pt-4 pb-6 ${pdf && sheet ? 'px-2 [scrollbar-gutter:stable]' : 'px-5'}`} aria-label={song.title}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h2 className="mt-0 mb-0 text-3xl font-bold">{song.title}</h2>
                      {pdf && files.length > 1 && (
                        <select
                          className="max-w-full rounded-md border bg-background px-2 py-1 text-base"
                          aria-label={t.setlist.chooseSheet}
                          value={sheet!.id}
                          onChange={(e) => setPicked((p) => ({ ...p, [song.id!]: e.target.value }))}
                        >
                          {files.map((f) => (
                            <option key={f.id} value={f.id}>{f.name}</option>
                          ))}
                        </select>
                      )}
                    </div>
                    {inlineText(song, cols) && <p className="text-muted-foreground">{inlineText(song, cols)}</p>}
                    {!pdf ? (
                      lyricsText
                    ) : sheet ? (
                      // Only the songs around the current one: every chart at once is a lot of canvas.
                      Math.abs(i - page) <= 1 && <SongSheet key={sheet.id} sheet={sheet} />
                    ) : (
                      <>
                        <p className="mt-3 text-lg text-muted-foreground italic">{t.setlist.noSheet}</p>
                        {lyricsText}
                      </>
                    )}
                    <p className="mt-6 text-lg text-muted-foreground">{songs[i + 1] ? t.setlist.next(songs[i + 1].song.title) : t.setlist.end}</p>
                  </article>
                )
              })
            : sets.map((set, i) => (
            <article
              key={i}
              className="show-set flex-[0_0_100%] snap-start snap-always overflow-y-auto px-5 pt-4 pb-6"
              aria-label={set.name}
              style={{ '--n': Math.max(set.songs.length, 6) } as React.CSSProperties}
            >
              <ol className={`m-0 leading-[1.15] font-bold marker:text-muted-foreground ${cols.includes('number') ? 'list-decimal pl-[1.4em]' : 'list-none pl-0'}`}>
                {set.songs.map((song, j) => (
                  <li key={j}>
                    {song.title}
                    {inlineText(song, cols) && <small className="text-[0.5em] font-normal text-muted-foreground"> {inlineText(song, cols)}</small>}
                    {notes && song.notes && <span className="block text-[max(0.4em,0.9rem)] font-normal whitespace-pre-wrap text-muted-foreground">{song.notes}</span>}
                  </li>
                ))}
              </ol>
              <p className="mt-4 text-lg text-muted-foreground">{sets[i + 1] ? t.setlist.next(sets[i + 1].name) : t.setlist.end}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

/** Stage-floor setlist: one page per set, big titles only. Hidden on screen; window.print() prints only this (styles.css). */
export function StagePrint({ title, sets }: { title: string; sets: Set[] }) {
  const { cols } = useShownFields('print')
  const notes = cols.includes('notes')
  // Portal to <body> so the print stylesheet can hide everything else; after mount, since there's no document on the server.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted) return null
  return createPortal(
    <div className="print-sheet">
      {sets.map((set, i) => (
        <section key={i} className="stage-page">
          <header className="text-[4mm] text-muted-foreground">
            <strong className="text-foreground">{set.name}</strong> · {title}
          </header>
          <ol
            className={`mt-[4mm] leading-[1.15] font-bold whitespace-nowrap ${cols.includes('number') ? 'list-decimal pl-[1.6em]' : 'list-none pl-0'}`}
            style={{ fontSize: `${stageFontMm(set.songs.map((s) => ({ title: s.title, extra: inlineText(s, cols), notes: notes ? (s.notes ?? '') : '' })))}mm` }}
          >
            {set.songs.map((song, j) => (
              <li key={j}>
                {song.title}
                {inlineText(song, cols) && (
                  <small className="font-normal text-muted-foreground" style={{ fontSize: `${small}em` }}>
                    {' '}
                    {inlineText(song, cols)}
                  </small>
                )}
                {notes && song.notes && (
                  <span className="block font-normal whitespace-pre-wrap text-muted-foreground" style={{ fontSize: `${small}em` }}>
                    {song.notes}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>,
    document.body,
  )
}
