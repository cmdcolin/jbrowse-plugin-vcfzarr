import AdapterType from '@jbrowse/core/pluggableElementTypes/AdapterType'

import configSchema from './configSchema.ts'

import type PluginManager from '@jbrowse/core/PluginManager'

export default function VcfZarrAdapterF(pluginManager: PluginManager) {
  pluginManager.addAdapterType(
    () =>
      new AdapterType({
        name: 'VcfZarrAdapter',
        displayName: 'VCF Zarr adapter',
        configSchema,
        getAdapterClass: () =>
          import('./VcfZarrAdapter.ts').then(r => r.default),
      }),
  )
}
