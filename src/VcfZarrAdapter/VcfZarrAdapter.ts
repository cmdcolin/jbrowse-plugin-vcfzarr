import { BaseFeatureDataAdapter } from '@jbrowse/core/data_adapters/BaseAdapter'
import { openLocation, resolveUriLocation } from '@jbrowse/core/util/io'
import { ObservableCreate } from '@jbrowse/core/util/rxjs'
import * as zarr from 'zarrita'

import ZarrFeature from './ZarrFeature.ts'
import { binarySearchRange, buildContigRanges } from './util.ts'

import type { BaseOptions } from '@jbrowse/core/data_adapters/BaseAdapter'
import type { Feature, Region } from '@jbrowse/core/util'

export default class VcfZarrAdapter extends BaseFeatureDataAdapter {
  public static capabilities = ['getFeatures', 'getRefNames']

  private setupResult?: Promise<Awaited<ReturnType<typeof this.setupP>>>

  private async setupP() {
    const loc = resolveUriLocation(this.getConf('zarrLocation'))
    const url = loc.uri.endsWith('/') ? loc.uri : `${loc.uri}/`
    const store = new zarr.FetchStore(url)
    const root = await zarr.open(store, { kind: 'group' })

    const [
      contigIdData,
      sampleIdData,
      varContigData,
      varPosData,
      varAlleleArr,
      varIdArr,
      varQualArr,
      callGtArr,
    ] = await Promise.all([
      zarr
        .open(root.resolve('contig_id'), { kind: 'array' })
        .then(a => zarr.get(a)),
      zarr
        .open(root.resolve('sample_id'), { kind: 'array' })
        .then(a => zarr.get(a)),
      zarr
        .open(root.resolve('variant_contig'), { kind: 'array' })
        .then(a => zarr.get(a)),
      zarr
        .open(root.resolve('variant_position'), { kind: 'array' })
        .then(a => zarr.get(a)),
      zarr.open(root.resolve('variant_allele'), { kind: 'array' }),
      zarr.open(root.resolve('variant_id'), { kind: 'array' }),
      zarr.open(root.resolve('variant_quality'), { kind: 'array' }),
      zarr.open(root.resolve('call_genotype'), { kind: 'array' }),
    ])

    const contigIds = Array.from(contigIdData.data as string[])
    const sampleIds = Array.from(sampleIdData.data as string[])
    const positions = varPosData.data as Int32Array
    const contigs = varContigData.data as Int32Array

    const contigMap = new Map<string, number>()
    for (const [i, contigId] of contigIds.entries()) {
      contigMap.set(contigId, i)
    }

    const contigRanges = buildContigRanges(contigs)

    let callGtPhasedArr: zarr.Array<zarr.DataType, zarr.FetchStore> | undefined
    try {
      callGtPhasedArr = await zarr.open(root.resolve('call_genotype_phased'), {
        kind: 'array',
      })
    } catch {
      // optional
    }

    return {
      contigIds,
      sampleIds,
      contigMap,
      positions,
      contigRanges,
      varAlleleArr,
      varIdArr,
      varQualArr,
      callGtArr,
      callGtPhasedArr,
    }
  }

  private async setup() {
    if (!this.setupResult) {
      this.setupResult = this.setupP()
    }
    return this.setupResult
  }

  async getRefNames() {
    const { contigIds } = await this.setup()
    return contigIds
  }

  getFeatures(region: Region, opts: BaseOptions = {}) {
    return ObservableCreate<Feature>(async observer => {
      const { refName, start, end } = region
      const {
        contigMap,
        sampleIds,
        positions,
        contigRanges,
        varAlleleArr,
        varIdArr,
        varQualArr,
        callGtArr,
        callGtPhasedArr,
      } = await this.setup()

      const contigIdx = contigMap.get(refName)
      if (contigIdx === undefined) {
        observer.complete()
        return
      }

      const contigRange = contigRanges.get(contigIdx)
      if (!contigRange) {
        observer.complete()
        return
      }

      const range = binarySearchRange(positions, contigRange, start, end)
      if (range.start >= range.end) {
        observer.complete()
        return
      }

      const nVariants = range.end - range.start
      const variantSlice = [zarr.slice(range.start, range.end)] as const

      const [alleleData, idData, qualData, gtData, phasedData] =
        await Promise.all([
          zarr.get(varAlleleArr, [...variantSlice, null]),
          zarr.get(varIdArr, [...variantSlice]),
          zarr.get(varQualArr, [...variantSlice]),
          zarr.get(callGtArr, [...variantSlice, null, null]),
          callGtPhasedArr
            ? zarr.get(callGtPhasedArr, [...variantSlice, null])
            : undefined,
        ])

      const alleles = alleleData.data as string[]
      const ids = idData.data as string[]
      const quals = qualData.data as Float32Array
      const genotypes = gtData.data as Int8Array
      // phasedData.data is a zarr BoolArray, access .bytes for the underlying Uint8Array
      const phased = phasedData
        ? ((phasedData.data as any).bytes as Uint8Array)
        : undefined
      const nSamples = sampleIds.length
      const nAlleles = alleleData.shape[1]!
      const ploidy = gtData.shape[2]!

      for (let vi = 0; vi < nVariants; vi++) {
        const alleleOffset = vi * nAlleles
        const ref = alleles[alleleOffset]!
        const altAlleles: string[] = []
        for (let ai = 1; ai < nAlleles; ai++) {
          const a = alleles[alleleOffset + ai]!
          if (a !== '' && a !== '.') {
            altAlleles.push(a)
          }
        }

        const pos = positions[range.start + vi]!
        const varStart = pos - 1
        const varEnd = varStart + ref.length

        const gtOffset = vi * nSamples * ploidy
        const callGenotype = genotypes.subarray(
          gtOffset,
          gtOffset + nSamples * ploidy,
        )
        const phasedOffset = vi * nSamples
        const callGenotypePhased = phased?.subarray(
          phasedOffset,
          phasedOffset + nSamples,
        )

        observer.next(
          new ZarrFeature({
            id: `${this.id}-${refName}-${range.start + vi}`,
            data: {
              refName,
              start: varStart,
              end: varEnd,
              REF: ref,
              ALT: altAlleles,
              name: ids[vi] && ids[vi] !== '.' ? ids[vi] : undefined,
              QUAL: quals[vi],
            },
            callGenotype,
            callGenotypePhased,
            ploidy,
            sampleNames: sampleIds,
          }),
        )
      }
      observer.complete()
    }, opts.stopToken)
  }

  async getSources() {
    const conf = this.getConf('samplesTsvLocation')
    const { sampleIds } = await this.setup()

    if (conf.uri === '' || conf.uri === '/path/to/samples.tsv') {
      return sampleIds.map(name => ({ name }))
    }

    const txt = await openLocation(conf).readFile('utf8')
    const lines = txt.split(/\n|\r\n|\r/)
    const header = lines[0]!.split('\t')
    const s = new Set(sampleIds)
    return lines
      .slice(1)
      .filter(Boolean)
      .map(line => {
        const cols = line.split('\t')
        return {
          name: cols[0]!,
          ...Object.fromEntries(
            cols.slice(1).map((c, idx) => [header[idx + 1]!, c] as const),
          ),
        }
      })
      .filter(f => s.has(f.name))
  }

  freeResources() {}
}
