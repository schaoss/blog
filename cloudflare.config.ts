import { siteHostname } from './src/address.ts'

export default {
  worker: {
    name: 'blog',
    compatibilityDate: '2027-01-01',
    domains: [siteHostname],
    workersDev: false,
    previewUrls: false,
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
    },
    observability: { enabled: false },
  },
}
