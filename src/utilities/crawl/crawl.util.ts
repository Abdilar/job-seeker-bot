import type { Locator, Page } from 'playwright'
import { RENDER_ELEMENT_TIMEOUT, type ECrawlJobMode, type ECrawlMode } from '../../constants'
import type { JobProvider } from '../../crawlers'
import { IranTalentCreator, JobInJaCreator, JobVisionCreator } from '../../crawlers'
import type { IJobService } from '../../services'
import { EProvider } from '../../types'

export function providersCreator(
  service: IJobService,
  providers: EProvider[],
  jobMode?: ECrawlJobMode,
  crawlMode?: ECrawlMode,
): JobProvider[] {
  const result: JobProvider[] = []
  for (const provider of Object.values(providers)) {
    switch (provider) {
      case EProvider.JOB_IN_JA:
        result.push(new JobInJaCreator(service, jobMode, crawlMode))
        break
      case EProvider.JOB_VISION:
        result.push(new JobVisionCreator(service, jobMode, crawlMode))
        break
      case EProvider.IRAN_TALENT:
        result.push(new IranTalentCreator(service, jobMode, crawlMode))
        break
      default:
        break
    }
  }
  return result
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
