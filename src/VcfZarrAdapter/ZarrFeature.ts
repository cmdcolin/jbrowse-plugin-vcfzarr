import { getBpDisplayStr } from '@jbrowse/core/util'

import { genotypeToString } from './util.ts'

import type { Feature, SimpleFeatureSerialized } from '@jbrowse/core/util'

function getDescription(ref: string, alt: string[]) {
  if (alt.length === 0) {
    return 'no alternative alleles'
  }
  if (alt.every(a => a.startsWith('<') || a.includes('[') || a.includes(']'))) {
    return alt.join(',')
  }
  const r = ref.length > 10 ? getBpDisplayStr(ref.length) : ref
  return `${r} -> ${alt.map(a => (a.length > 10 ? getBpDisplayStr(a.length) : a)).join(',')}`
}

interface ZarrFeatureData {
  refName: string
  start: number
  end: number
  REF: string
  ALT: string[]
  name?: string
  QUAL?: number
}

export default class ZarrFeature implements Feature {
  private data: ZarrFeatureData

  private _id: string

  callGenotype: Int8Array

  callGenotypePhased?: Uint8Array

  ploidy: number

  sampleNames: string[]

  private _genotypes?: Record<string, string>

  constructor(args: {
    id: string
    data: ZarrFeatureData
    callGenotype: Int8Array
    callGenotypePhased?: Uint8Array
    ploidy: number
    sampleNames: string[]
  }) {
    this._id = args.id
    this.data = args.data
    this.callGenotype = args.callGenotype
    this.callGenotypePhased = args.callGenotypePhased
    this.ploidy = args.ploidy
    this.sampleNames = args.sampleNames
  }

  get(field: string): any {
    if (field === 'samples') {
      return this.samples()
    }
    if (field === 'genotypes') {
      return this.genotypes()
    }
    if (field === 'callGenotype') {
      return this.callGenotype
    }
    if (field === 'callGenotypePhased') {
      return this.callGenotypePhased
    }
    if (field === 'ploidy') {
      return this.ploidy
    }
    if (field === 'sampleNames') {
      return this.sampleNames
    }
    if (field === 'description') {
      return getDescription(this.data.REF, this.data.ALT)
    }
    return this.data[field as keyof ZarrFeatureData]
  }

  id() {
    return this._id
  }

  parent() {
    return undefined
  }

  children() {
    return undefined
  }

  genotypes() {
    if (!this._genotypes) {
      const nSamples = this.sampleNames.length
      const result: Record<string, string> = {}
      for (let si = 0; si < nSamples; si++) {
        const alleleIndices: number[] = []
        for (let pi = 0; pi < this.ploidy; pi++) {
          alleleIndices.push(this.callGenotype[si * this.ploidy + pi]!)
        }
        const isPhased = this.callGenotypePhased
          ? Boolean(this.callGenotypePhased[si])
          : false
        result[this.sampleNames[si]!] = genotypeToString(
          alleleIndices,
          isPhased,
        )
      }
      this._genotypes = result
    }
    return this._genotypes
  }

  samples() {
    const genotypes = this.genotypes()
    const result: Record<string, Record<string, unknown[]>> = {}
    for (const [name, gt] of Object.entries(genotypes)) {
      result[name] = { GT: [gt] }
    }
    return result
  }

  toJSON(): SimpleFeatureSerialized {
    return {
      uniqueId: this._id,
      ...this.data,
      description: getDescription(this.data.REF, this.data.ALT),
      samples: this.samples(),
    }
  }
}
