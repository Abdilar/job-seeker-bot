import { ECrawlJobMode } from './constants'
import { JobRepository } from './repositories'
import { JobService } from './services'
import type { EProvider, CrawlerJobArgumentsType } from './types'
import { providersCreator } from './utilities'

async function run() {
  const args: Partial<CrawlerJobArgumentsType>[] = process.argv
    .filter((arg: string) => arg.startsWith('--'))
    .map((item) => {
      const key = item
        .split('=')[0]
        .replaceAll('--', '')
        .split('-')
        .map((i, index) => {
          if (index !== 0) {
            return i[0].toUpperCase() + i.split('').splice(1).join('')
          }
          return i
        })
        .join('')
      const value = item.split('=')[1].toUpperCase()

      return { [key]: value }
    })

  const crawlArgs: CrawlerJobArgumentsType = Object.assign({}, ...args) as CrawlerJobArgumentsType

  if (!crawlArgs?.provider) {
    // eslint-disable-next-line no-console
    console.error("Job: we don't find any provider...")
    return
  }

  const repository = new JobRepository()
  const jobService = new JobService(repository)
  const jobMode: ECrawlJobMode = crawlArgs.jobMode ?? ECrawlJobMode.SUMMARY
  // eslint-disable-next-line no-console
  console.log({ jobMode, crawlArgs })
  if (jobMode === ECrawlJobMode.SUMMARY) {
    await crawlSummaryJob(jobService, crawlArgs.provider)
  } else {
    await crawlDetailJob(jobService, crawlArgs.provider)
  }
}

async function crawlSummaryJob(service: JobService, eProvider: EProvider) {
  const provider = providersCreator(service, [eProvider], ECrawlJobMode.SUMMARY)[0]

  try {
    const providerName = provider.constructor.name.replaceAll('Creator', '')
    // eslint-disable-next-line no-console
    console.log(`Start crawling summary ${providerName} job...`)
    const jobs = await provider.crawlJobsByCount(3)
    // eslint-disable-next-line no-console
    console.log(`Finish crawling summary ${providerName} and Show ${jobs.length} jobs`)
    if (jobs.length) {
      await service.saveAll(jobs)
      // eslint-disable-next-line no-console
      console.log(`All ${providerName} jobs saved successfully`)
    }
    // eslint-disable-next-line no-console
    console.log({ jobs })
  } finally {
    await provider.closeBrowser()
    // eslint-disable-next-line no-console
    console.log('Browser closed...')
  }
}

async function crawlDetailJob(service: JobService, eProvider: EProvider) {
  const provider = providersCreator(service, [eProvider], ECrawlJobMode.DETAIL)[0]

  try {
    const providerName = provider.constructor.name.replaceAll('Creator', '')
    // eslint-disable-next-line no-console
    console.log(`Start crawling detail ${providerName} job...`)
    const jobDetail = await provider.crawlJobDetailByCount(3)
    // eslint-disable-next-line no-console
    console.log(`Finish crawling detail ${providerName}`)
    // eslint-disable-next-line no-console
    console.log({ jobDetail: jobDetail.length })
  } finally {
    await provider.closeBrowser()
    // eslint-disable-next-line no-console
    console.log('Browser closed...')
  }
}

run()
  .then(() => {
    // eslint-disable-next-line no-console
    console.log('Crawler finished successfully')
    process.exit(0)
  })
  .catch((error) => {
    // eslint-disable-next-line no-console
    console.error('Crawler failed:', error)
    process.exit(1)
  })
  .finally(() => process.exit(0))
