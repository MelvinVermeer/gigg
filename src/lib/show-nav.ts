// Page-turner pedals in lyrics mode's PDF view: page down through the song first, then on to the
// next one (and the other way round for previous).

/** The song's scroll box: scrollTop, scrollHeight and clientHeight. */
export type ScrollBox = { top: number; height: number; view: number }

export type PdfMove = { scrollTo: number } | { song: 1 | -1 }

/** Rounding and sub-pixel layout: this close to an end counts as there. */
const slack = 2

export function pdfStep(dir: 1 | -1, { top, height, view }: ScrollBox): PdfMove {
  const max = Math.max(0, height - view)
  if (dir > 0) return top >= max - slack ? { song: 1 } : { scrollTo: Math.min(max, top + view) }
  return top <= slack ? { song: -1 } : { scrollTo: Math.max(0, top - view) }
}
