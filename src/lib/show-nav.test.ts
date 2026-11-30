import { expect, it } from 'vitest'
import { pdfStep } from './show-nav'

const box = (top: number, height = 3000, view = 1000) => ({ top, height, view })

it('next scrolls down one screen, then goes to the next song at the bottom', () => {
  expect(pdfStep(1, box(0))).toEqual({ scrollTo: 1000 })
  expect(pdfStep(1, box(1000))).toEqual({ scrollTo: 2000 })
  expect(pdfStep(1, box(1500))).toEqual({ scrollTo: 2000 }) // never past the bottom
  expect(pdfStep(1, box(2000))).toEqual({ song: 1 })
  expect(pdfStep(1, box(1999))).toEqual({ song: 1 }) // sub-pixel short of the bottom
})

it('previous scrolls up one screen, then goes to the previous song at the top', () => {
  expect(pdfStep(-1, box(2000))).toEqual({ scrollTo: 1000 })
  expect(pdfStep(-1, box(500))).toEqual({ scrollTo: 0 })
  expect(pdfStep(-1, box(0))).toEqual({ song: -1 })
  expect(pdfStep(-1, box(1))).toEqual({ song: -1 })
})

it('a song that fits on one screen moves straight on', () => {
  expect(pdfStep(1, box(0, 800))).toEqual({ song: 1 })
  expect(pdfStep(-1, box(0, 800))).toEqual({ song: -1 })
})
