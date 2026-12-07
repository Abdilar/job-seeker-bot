import type { Locator } from 'playwright'
import { EContractType, EProvider } from '../../../types'
import type { ICompany, ICrawledJob, ICrawledJobDetail, ILocation, ISalary } from '../../../types'
import { TODAY } from '../../../constants'
import {
  COMPANY_SELECTOR,
  IRAN_TALENT_ORIGIN,
  JOB_ID_PATTERN,
  LOCATION_SELECTOR,
  PASSED_DAYS_BUCKETS,
  PASSED_DAYS_SELECTOR,
  SALARY_SELECTOR,
  TITLE_SELECTOR,
} from './iran-talent.constant'
import type { IJobParserStrategy } from '../job.model'
import { getLocatorText, toEnglishDigits } from '../../utilities'
import { convertDaysAgoToJalaliDate } from '../../../utilities'
import { IRAN_LOCATION } from '../../constants'

export class IranTalentParser implements IJobParserStrategy {
  // NOTE: The provider reads the contract types once per page and hands them to a new strategy, so this one answers from its map alone and never touches the Playwright page.
  constructor(private readonly contractTypes: Map<string, EContractType> = new Map()) {}

  async parseSummary(content: Locator): Promise<ICrawledJob | undefined> {
    try {
      const href = await content.getAttribute('href')
      if (!href) {
        throw new Error('Url not found...')
      }
      const { url, id } = this.parseUrl(href)
      const title = await getLocatorText(content.locator(TITLE_SELECTOR))
      const passedDateAttribute = await getLocatorText(content.locator(PASSED_DAYS_SELECTOR))
      const postedAt = convertDaysAgoToJalaliDate(this.parsePassedDays(passedDateAttribute))
      const companyAttribute = await getLocatorText(content.locator(COMPANY_SELECTOR))
      const company: ICompany = this.parseCompany(companyAttribute)
      const locationAttribute = await getLocatorText(content.locator(LOCATION_SELECTOR))
      const location: ILocation = this.parseLocation(locationAttribute)

      return {
        title: title.trim(),
        url,
        provider: EProvider.IRAN_TALENT,
        postedAt,
        contractType: this.getContractType(id),
        location,
        company,
      }
    } catch {
      // eslint-disable-next-line no-console
      console.error(`IranTalent parser has been occurred an Error!`)
      return undefined
    }
  }

  async parseDetail(content: Locator, url: string): Promise<ICrawledJobDetail | undefined> {
    try {
      const salary: ISalary = {
        raw: await getLocatorText(content.locator(SALARY_SELECTOR)),
      }

      return {
        applicationUrl: url,
        salary,
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(`IranTalent detail parser has been occurred an Error!`, { error })
      return undefined
    }
  }

  // INFO: Only a page whose whole search state is unusable is reported by the provider; a single record without an employment type is ordinary IranTalent data and keeps the card-level default.
  private getContractType(jobId: string): EContractType {
    return this.contractTypes.get(jobId) ?? EContractType.FULL_TIME
  }

  private parseUrl(href: string): { url: string; id: string } {
    const { pathname } = new URL(href, IRAN_TALENT_ORIGIN)
    const [, jobId] = pathname.match(JOB_ID_PATTERN) ?? []

    if (!jobId) {
      throw new Error('Job id not found...')
    }

    return { url: `${IRAN_TALENT_ORIGIN}${pathname}`, id: jobId }
  }

  private parsePassedDays(passedDays: string): string {
    const label = passedDays.trim()
    const days = toEnglishDigits(label).replaceAll(/\D/g, '').trim()

    return PASSED_DAYS_BUCKETS[label] || days || TODAY
  }

  private parseCompany(name: string): ICompany {
    return {
      fullName: name.trim(),
    }
  }

  // INFO: `Location` has no city column, so the card's city text lands in `province`; Jobinja fills the same field with a province.
  private parseLocation(city: string): ILocation {
    return {
      country: IRAN_LOCATION,
      province: city.trim(),
    }
  }
}
