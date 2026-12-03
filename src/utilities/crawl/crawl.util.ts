import type { Locator, Page } from 'playwright'
import { RENDER_ELEMENT_TIMEOUT, type ECrawlJobMode, type ECrawlMode } from '../../constants'
import type { JobProvider } from '../../crawlers'
import { IranTalentCreator, JobInJaCreator, JobVisionCreator } from '../../crawlers'
import type { IJobService } from '../../services'
import { EProvider } from '../../types'

export function providerCreator(
  service: IJobService,
  provider?: EProvider,
  jobMode?: ECrawlJobMode,
  crawlMode?: ECrawlMode,
): JobProvider {
  switch (provider) {
    case EProvider.JOB_IN_JA:
      return new JobInJaCreator(service, jobMode, crawlMode)
    case EProvider.JOB_VISION:
      return new JobVisionCreator(service, jobMode, crawlMode)
    case EProvider.IRAN_TALENT:
      return new IranTalentCreator(service, jobMode, crawlMode)
    default:
      return new JobInJaCreator(service, jobMode, crawlMode)
  }
}

export function getElement(page: Page, selector: string): Locator {
  return page.locator(selector)
}

export async function waitForElements(page: Page, selector: string): Promise<void> {
  try {
    // NOTE: Elements hydrate after the document is ready,
    // so a successful navigation alone does not mean they exist.
    await page
      .locator(selector)
      .first()
      .waitFor({ state: 'visible', timeout: RENDER_ELEMENT_TIMEOUT })
  } catch {
    throw new Error(`Provider: the ${selector} element has not been rendered.`)
  }
}
