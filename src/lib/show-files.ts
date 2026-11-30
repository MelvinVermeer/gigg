// What lyrics mode's PDF view shows per song: the song's own PDFs and images, never event or
// band files. The first upload is shown; later ones can be picked from a dropdown.

export type Sheet = { id: string; name: string; contentType: string }

type Row = Sheet & { songId: string | null; eventId: string | null; createdAt: Date; archivedAt: Date | null }

const sheetType = /^(application\/pdf|image\/(png|jpeg|webp))\s*(;|$)/i

export const isSheet = (contentType: string) => sheetType.test(contentType)
export const isPdf = (sheet: Sheet) => /^application\/pdf/i.test(sheet.contentType)

/** Per song id: its sheets, oldest upload first. */
export function sheetsBySong(rows: Row[]): Record<string, Sheet[]> {
  const out: Record<string, Sheet[]> = {}
  const shown = rows
    .filter((r) => r.songId && !r.eventId && !r.archivedAt && isSheet(r.contentType))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
  for (const { id, name, contentType, songId } of shown) (out[songId!] ??= []).push({ id, name, contentType })
  return out
}
