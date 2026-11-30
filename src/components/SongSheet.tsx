import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask } from 'pdfjs-dist'
import { useT } from '#/lib/i18n'
import { loadFile } from '#/lib/sheet-cache'
import { isPdf } from '#/lib/show-files'
import type { Sheet } from '#/lib/show-files'

let pdfjs: Promise<typeof import('pdfjs-dist')> | undefined

/** pdf.js and its worker, loaded on first use (also to have it cached for offline, see ShowMode). */
export function loadPdfjs() {
  pdfjs ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(
    ([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default
      return lib
    },
    (e) => {
      pdfjs = undefined // try again next time, e.g. once back online
      throw e
    },
  )
  return pdfjs
}

/** The box's width in CSS pixels, updated on resize (rotating a tablet). */
function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setWidth(Math.round(el.clientWidth))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return width
}

type Status = 'loading' | 'ready' | 'offline' | 'error'

/**
 * A song's PDF or image at the screen's width; PDF pages stacked so you scroll down through them.
 * Canvas, not an iframe or the browser's PDF viewer, so swiping between songs keeps working.
 */
export function SongSheet({ sheet }: { sheet: Sheet }) {
  const t = useT()
  const box = useRef<HTMLDivElement>(null)
  const pages = useRef<HTMLDivElement>(null)
  const width = useWidth(box)
  const [status, setStatus] = useState<Status>('loading')
  const [image, setImage] = useState<string>()

  useEffect(() => {
    if (!width) return
    let alive = true
    let objectUrl: string | undefined
    let task: PDFDocumentLoadingTask | undefined
    ;(async () => {
      try {
        const blob = await loadFile(sheet.id)
        if (!alive) return
        if (!isPdf(sheet)) {
          objectUrl = URL.createObjectURL(blob)
          setImage(objectUrl)
          setStatus('ready')
          return
        }
        const [lib, bytes] = await Promise.all([loadPdfjs(), blob.arrayBuffer()])
        if (!alive) return
        task = lib.getDocument({ data: new Uint8Array(bytes) })
        const doc = await task.promise
        const target = pages.current
        if (!alive || !target) return
        // Sharp on high-density screens, capped: a phone at 3x makes huge canvases for little gain.
        const density = Math.min(window.devicePixelRatio || 1, 2)
        // First time: show pages as they're drawn. After a resize: keep the old pages until all new
        // ones are drawn. Clearing first collapses the height, so the scroll position jumps.
        const redraw = target.childElementCount > 0
        const drawn: HTMLCanvasElement[] = []
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n)
          if (!alive) return
          const viewport = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * density })
          const canvas = document.createElement('canvas')
          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          canvas.className = 'block w-full bg-white'
          canvas.setAttribute('role', 'img')
          canvas.setAttribute('aria-label', `${sheet.name} ${n}/${doc.numPages}`)
          await page.render({ canvas, viewport }).promise
          if (!alive) return
          drawn.push(canvas)
          if (!redraw) target.append(canvas)
          if (n === 1) setStatus('ready')
        }
        if (redraw) target.replaceChildren(...drawn)
      } catch {
        if (alive) setStatus(navigator.onLine ? 'error' : 'offline')
      }
    })()
    return () => {
      alive = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      void task?.destroy() // also stops its worker
    }
  }, [sheet.id, width])

  return (
    <div ref={box} className="song-sheet mt-3">
      {status === 'loading' && <p className="text-lg text-muted-foreground">{t.setlist.sheetLoading}</p>}
      {status === 'offline' && <p className="text-lg text-muted-foreground">{t.setlist.sheetOffline}</p>}
      {status === 'error' && <p className="text-lg text-muted-foreground">{t.setlist.sheetError}</p>}
      {image ? <img src={image} alt={sheet.name} className="block w-full" /> : <div ref={pages} className="flex flex-col gap-2" />}
    </div>
  )
}
