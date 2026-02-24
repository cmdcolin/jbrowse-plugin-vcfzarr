import { ConfigurationSchema } from '@jbrowse/core/configuration'

const VcfZarrAdapter = ConfigurationSchema(
  'VcfZarrAdapter',
  {
    zarrLocation: {
      type: 'fileLocation',
      defaultValue: {
        uri: '/path/to/data.zarr',
        locationType: 'UriLocation',
      },
    },
    samplesTsvLocation: {
      type: 'fileLocation',
      defaultValue: {
        uri: '/path/to/samples.tsv',
        locationType: 'UriLocation',
      },
    },
  },
  { explicitlyTyped: true },
)

export default VcfZarrAdapter
