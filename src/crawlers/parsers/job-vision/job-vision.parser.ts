import type { Locator } from 'playwright'
import { EContractType, EProvider } from '../../../types'
import type { ICompany, ICrawledJob, ICrawledJobDetail, ILocation } from '../../../types'
import { TODAY } from '../../../constants'
import {
  COMPANY_SELECTOR,
  JOB_ID_PATTERN,
  JOB_VISION_ORIGIN,
  LOCATION_SELECTOR,
  PART_TIME_SELECTOR,
  PASSED_DAYS_SELECTOR,
  TITLE_SELECTOR,
  YESTERDAY,
} from './job-vision.constant'
import type { IJobParserStrategy } from '../job.model'
import { toEnglishDigits } from '../../utilities'
import { convertDaysAgoToJalaliDate } from '../../../utilities'
import { IRAN_LOCATION } from '../../constants'

export class JobVisionParser implements IJobParserStrategy {
  async parseSummary(content: Locator): Promise<ICrawledJob | undefined> {
    try {
      const href = await content.getAttribute('href')
      if (!href) {
        throw new Error('Url not found...')
      }
      const url = this.parseUrl(href)
      const title = await this.getText(content.locator(TITLE_SELECTOR))
      const passedDateAttribute = await this.getText(content.locator(PASSED_DAYS_SELECTOR))
      const postedAt = convertDaysAgoToJalaliDate(this.parsePassedDays(passedDateAttribute))
      const companyAttribute = await this.getText(content.locator(COMPANY_SELECTOR))
      const company: ICompany = this.parseCompany(companyAttribute)
      const locationAttribute = await this.getText(content.locator(LOCATION_SELECTOR))
      const location: ILocation = this.parseLocation(locationAttribute)
      const isPartTime = (await content.locator(PART_TIME_SELECTOR).count()) > 0

      return {
        title: title.trim(),
        url,
        provider: EProvider.JOB_VISION,
        postedAt,
        contractType: isPartTime ? EContractType.PART_TIME : EContractType.FULL_TIME,
        location,
        company,
      }
    } catch {
      // eslint-disable-next-line no-console
      console.error(`JobVision parser has been occurred an Error!`)
      return undefined
    }
  }

  async parseDetail(content: Locator, url: string): Promise<ICrawledJobDetail | undefined> {
    try {
      const rawSalary = (await content.locator('.yn_price').textContent()) ?? ''

      return {
        salary: {
          raw: rawSalary,
        },
        applicationUrl: url,
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(`JobVision detail parser has been occurred an Error!`, { error })
      return undefined
    }
  }

  private async getText(locator: Locator): Promise<string> {
    // NOTE: Card selectors such as `div.label-01` can resolve to several nodes, and a multi-match read fails strict mode.
    const firstMatch = locator.first()

    return (await firstMatch.count()) ? (await firstMatch.textContent()) || '' : ''
  }

  private parseUrl(href: string): string {
    const { origin, pathname } = new URL(href, JOB_VISION_ORIGIN)
    const [, jobId] = pathname.match(JOB_ID_PATTERN) ?? []

    if (!jobId) {
      throw new Error('Job id not found...')
    }

    return `${origin}/jobs/${jobId}`
  }

  private parsePassedDays(passedDays: string): string {
    if (passedDays.trim() === YESTERDAY) {
      return '1'
    }

    return toEnglishDigits(passedDays).replaceAll(/\D/g, '').trim() || TODAY
  }

  private parseCompany(name: string): ICompany {
    return {
      fullName: name.trim(),
    }
  }

  // NOTE: `Location` has no city column, so the card's city text lands in `province`;
  private parseLocation(city: string): ILocation {
    return {
      country: IRAN_LOCATION,
      province: city.trim(),
    }
  }
}
