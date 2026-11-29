import type { ECrawlJobMode, ECrawlMode } from '../../constants'
import type { JobProvider } from '../../crawlers'
import { JobInJaCreator, JobVisionCreator } from '../../crawlers'
import type { IJobService } from '../../services'
import { EProvider } from '../../types'

export function providerCreator(
  service: IJobService,
  provider?: EProvider,
  jobMode?: ECrawlJobMode,
  crawlMode?: ECrawlMode,
): JobProvider {
  // TODO: add all providers
  switch (provider) {
    case EProvider.JOB_IN_JA:
      return new JobInJaCreator(service, jobMode, crawlMode)
    case EProvider.JOB_VISION:
      return new JobVisionCreator(service, jobMode, crawlMode)
    default:
      return new JobInJaCreator(service, jobMode, crawlMode)
  }
}
