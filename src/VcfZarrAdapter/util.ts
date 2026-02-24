export function genotypeToString(alleles: number[], phased: boolean) {
  const sep = phased ? '|' : '/'
  return alleles
    .filter(a => a !== -2)
    .map(a => (a === -1 ? '.' : String(a)))
    .join(sep)
}

export function buildContigRanges(contigs: Int32Array) {
  const ranges = new Map<number, { start: number; end: number }>()
  let currentContig = -1
  let rangeStart = 0
  for (let i = 0, l = contigs.length; i < l; i++) {
    const c = contigs[i]!
    if (c !== currentContig) {
      if (currentContig !== -1) {
        ranges.set(currentContig, { start: rangeStart, end: i })
      }
      currentContig = c
      rangeStart = i
    }
  }
  if (currentContig !== -1) {
    ranges.set(currentContig, { start: rangeStart, end: contigs.length })
  }
  return ranges
}

export function binarySearchRange(
  positions: Int32Array,
  contigRange: { start: number; end: number },
  queryStart: number,
  queryEnd: number,
) {
  const { start: cStart, end: cEnd } = contigRange

  let lo = cStart
  let hi = cEnd
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (positions[mid]! - 1 < queryStart) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }
  const rangeStart = lo

  hi = cEnd
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (positions[mid]! - 1 < queryEnd) {
      lo = mid + 1
    } else {
      hi = mid
    }
  }

  return rangeStart >= lo
    ? { start: 0, end: 0 }
    : { start: rangeStart, end: lo }
}
