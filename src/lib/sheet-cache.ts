// Song sheets (PDFs, images) for lyrics mode, kept in the service worker's cache under their own
// /api/files/:id URL. In Blob mode that URL redirects to a signed Blob link, and public/sw.js
// doesn't cache redirects, so the page stores the bytes itself. Files never change (a new upload
// gets a new id), so the cache is read first. Logging out clears it (UserMenu).
const CACHE = 'gigg' // public/sw.js

const url = (id: string) => `/api/files/${id}`
const inFlight = new Map<string, Promise<Blob>>()

const openCache = () => globalThis.caches?.open(CACHE).catch(() => undefined) ?? Promise.resolve(undefined)

function download(id: string) {
  let p = inFlight.get(id)
  if (!p) {
    p = (async () => {
      const res = await fetch(url(id))
      if (!res.ok) throw new Error(`File ${id}: ${res.status}`)
      const blob = await res.blob()
      const type = blob.type || res.headers.get('content-type') || 'application/octet-stream'
      await (await openCache())?.put(url(id), new Response(blob, { headers: { 'content-type': type } })).catch(() => {})
      return blob
    })().finally(() => inFlight.delete(id))
    inFlight.set(id, p)
  }
  return p
}

/** The file's bytes: from the cache, otherwise downloaded and stored. Rejects offline when it isn't cached. */
export async function loadFile(id: string): Promise<Blob> {
  const hit = await (await openCache())?.match(url(id))
  return hit ? hit.blob() : download(id)
}

/** Make sure the file is available offline. */
export async function cacheFile(id: string): Promise<void> {
  if (await (await openCache())?.match(url(id))) return
  await download(id)
}
