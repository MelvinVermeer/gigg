import { expect, it } from 'vitest'
import { sheetsBySong } from './show-files'

const at = (n: number) => new Date(2026, 0, n)
const row = (id: string, contentType: string, n: number, more: { songId?: string | null; eventId?: string | null; archivedAt?: Date | null } = {}) => ({
  id,
  name: `${id}.file`,
  contentType,
  createdAt: at(n),
  songId: 'song',
  eventId: null,
  archivedAt: null,
  ...more,
})

it("keeps only a song's own PDFs and images, oldest first", () => {
  const sheets = sheetsBySong([
    row('late', 'application/pdf', 3),
    row('png', 'image/png', 2),
    row('first', 'image/jpeg', 1),
    row('webp', 'image/webp', 4),
    row('audio', 'audio/mpeg', 0),
    row('gif', 'image/gif', 0),
    row('svg', 'image/svg+xml', 0),
    row('text', 'text/plain', 0),
  ])
  expect(sheets.song.map((s) => s.id)).toEqual(['first', 'png', 'late', 'webp'])
  expect(sheets.song[0]).toEqual({ id: 'first', name: 'first.file', contentType: 'image/jpeg' })
})

it('never uses band-level, event or archived files', () => {
  const sheets = sheetsBySong([
    row('band', 'application/pdf', 1, { songId: null }),
    row('event', 'application/pdf', 1, { songId: null, eventId: 'ev' }),
    row('gone', 'application/pdf', 1, { archivedAt: at(5) }),
  ])
  expect(sheets).toEqual({})
})

it('groups per song and accepts type parameters', () => {
  const sheets = sheetsBySong([row('a', 'application/pdf; name=x', 1, { songId: 'a' }), row('b', 'APPLICATION/PDF', 1, { songId: 'b' })])
  expect(Object.keys(sheets).sort()).toEqual(['a', 'b'])
})
