import type { Locator, Page } from 'playwright'
import { WAIT_UNTIL } from '../../constants'
import type { IJobProvider } from '../job.model'
import type { EContractType, ICrawledJobDetail, IExtractedJob, IJob } from '../../../types'
import { EProvider, type ICrawledJob } from '../../../types'
import { type JobParser } from '../../parsers'
import { convertPersianContractTypeToEContractType, toEnglishDigits } from '../../utilities'
import {
  DETAIL_ELEMENT_SELECTOR,
  IRAN_TALENT_URL,
  JOB_ELEMENT_SELECTOR,
  SUMMARY_ELEMENT_SELECTOR,
} from './iran-talent.constant'
import { getElement, isRecent, randomDelay, waitForElements } from '../../../utilities'
import { JobExtractionService, type IJobService } from '../../../services'
import { ECrawlMode, TEHRAN_TIMEZONE } from '../../../constants'
import type { IIranTalentSearchState } from './iran-talent.model'
import { JobExtractionApi } from '../../../api'

export class IranTalentProduct implements IJobProvider {
  private lastPage: number = 1
  private currentPage: number = 1
  private mainSummaryElement?: Locator
  private searchStateLoaded = false
  private searchState?: IIranTalentSearchState
  private searchStateWarningShown = false

  constructor(
    private readonly page: Page,
    private readonly parser: JobParser,
    private readonly service: IJobService,
    private readonly mode: ECrawlMode,
  ) {}

  async initializeSummary(): Promise<void> {
    await this.page.goto(IRAN_TALENT_URL, { waitUntil: WAIT_UNTIL })
    await waitForElements(this.page, JOB_ELEMENT_SELECTOR)
    this.mainSummaryElement = getElement(this.page, SUMMARY_ELEMENT_SELECTOR)

    this.lastPage = await this.getLastPageFromPagination()
  }

  private async getLastPageFromPagination(): Promise<number> {
    const pageButtons = getElement(this.page, 'button.page-number')
    const pageButtonsTotal = await pageButtons.count()

    if (!pageButtonsTotal) {
      return 1
    }

    const labels = await pageButtons.allTextContents()
    const pageNumbers = labels
      .map((label) => Number(toEnglishDigits(label).replaceAll(/\D/g, '')))
      .filter((pageNumber) => pageNumber > 0)

    if (!pageNumbers.length) {
      // eslint-disable-next-line no-console
      console.error(`IranTalent Provider: Couldn't read the pagination: `, { labels })

      return 1
    }

    return Math.max(...pageNumbers)
  }

  private async goNextPage() {
    if (this.currentPage < this.lastPage) {
      this.currentPage++
      await this.page.goto(`${IRAN_TALENT_URL}&page=${this.currentPage}`, {
        waitUntil: WAIT_UNTIL,
      })
      await waitForElements(this.page, JOB_ELEMENT_SELECTOR)
      this.mainSummaryElement = getElement(this.page, SUMMARY_ELEMENT_SELECTOR)
    }
  }

  private async getFullJobs(): Promise<ICrawledJob[]> {
    const jobs: ICrawledJob[] = []

    for (let page = 1; page <= this.lastPage; page++) {
      try {
        // eslint-disable-next-line no-console
        console.info(`IranTalent Provider: Fetching page "${page}"`)
        const items = await this.fetchJobs()
        jobs.push(...items)

        if (page === this.lastPage) {
          break
        }

        // eslint-disable-next-line no-console
        console.info(`IranTalent Provider: Fetch has been done.`, {
          page,
          lastPage: this.lastPage,
          fetched: items.length,
        })
        await randomDelay(1_000, 3_000)
        await this.goNextPage()
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error(error)
        break
      }
    }

    return jobs
  }

  private async getIncrementalJobs(): Promise<ICrawledJob[]> {
    const jobs: ICrawledJob[] = []
    const latestJob = await this.service.getLatestJobByProvider(EProvider.IRAN_TALENT)

    let shouldContinue = true
    for (let page = 1; shouldContinue && page <= this.lastPage; page++) {
      try {
        // eslint-disable-next-line no-console
        console.info(`IranTalent Provider: Fetching page "${page}"`)
        const items = await this.fetchJobs()
        const recentJobs = items.filter(
          (item) => !item.postedAt || isRecent(item.postedAt, latestJob?.postedAt, TEHRAN_TIMEZONE),
        )
        jobs.push(...recentJobs)
        const lastJob = items.at(-1)
        shouldContinue = lastJob
          ? !lastJob.postedAt || isRecent(lastJob.postedAt, latestJob?.postedAt, TEHRAN_TIMEZONE)
          : false
        // eslint-disable-next-line no-console
        console.info(`IranTalent Provider: Fetch has been done.`, {
          page,
          lastPage: this.lastPage,
          fetched: items.length,
          recent: recentJobs.length,
          shouldContinue,
        })

        await randomDelay(1_000, 3_000)
        await this.goNextPage()
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error(error)
        break
      }
    }

    return jobs
  }

  async getJobs(): Promise<ICrawledJob[]> {
    return this.mode === ECrawlMode.FULL ? this.getFullJobs() : this.getIncrementalJobs()
  }

  private async fetchJobs(count?: number): Promise<ICrawledJob[]> {
    if (!this.mainSummaryElement) {
      throw new Error(`mainSummaryElement is required: ${this.mainSummaryElement}`)
    }

    // NOTE: `fetchJobs()` runs once per navigated page, so the search state is read once per page here instead of being cached per parser.
    // this.parser.setParser(new IranTalentParser(await this.readContractTypes()))

    const jobElements = this.mainSummaryElement.locator(JOB_ELEMENT_SELECTOR)
    const jobCount = count ?? (await jobElements.count())

    if (!jobCount) {
      throw new Error('No job elements found.')
    }
    const jobs: Array<ICrawledJob> = []

    for (let index = 0; index < jobCount; index++) {
      const job = await this.parser.parseSummary(jobElements.nth(index))
      if (!job) {
        // eslint-disable-next-line no-console
        console.error(`Couldn't parse a job: `, { page: this.currentPage, index: index + 1 })
        continue
      }
      jobs.push(job)
    }

    return jobs
  }

  async getJobsByCount(count: number): Promise<ICrawledJob[]> {
    return await this.fetchJobs(count)
  }

  async getJobsWithoutDetail(count?: number): Promise<IJob[]> {
    const jobExtractionApi = new JobExtractionApi()
    const jobExtractionService = new JobExtractionService(jobExtractionApi)

    const jobsWithoutDetail = await this.service.getJobsWithoutDetail(EProvider.IRAN_TALENT, count)
    // eslint-disable-next-line no-console
    console.log(
      `IranTalent provider: getJobsWithoutDetail() -> Found ${jobsWithoutDetail.length} jobs without details.`,
    )
    const condition = jobsWithoutDetail.length
    // eslint-disable-next-line no-console
    console.log(`IranTalent provider: getJobsWithoutDetail() -> condition: ${condition}`)
    for (let index = 0; index < condition; index++) {
      try {
        const mainElement = await this.getJobDetailElement(jobsWithoutDetail[index])
        const description = await mainElement.innerText()
        const extractJobData = await jobExtractionService.extractJobDetail(description)

        const jobDetail = await this.parser.parseDetail(mainElement, jobsWithoutDetail[index].url)
        const data: ICrawledJobDetail | undefined = this.updateJobDetail(extractJobData, jobDetail)

        if (data) {
          const jobData = await this.service.saveJobDetail(jobsWithoutDetail[index].id, data)
          // eslint-disable-next-line no-console
          console.log(`JobVision provider: getJobsWithoutDetail() -> jobDetail:`, {
            detail: data,
            jobData,
          })
        }
      } catch (error) {
        // eslint-disable-next-line no-console
        console.log(`jobinja provider: getJobsWithoutDetail() -> error:`, {
          error,
        })
        continue
      }
    }
    return jobsWithoutDetail
  }

  async getJobsWithoutDetailByCount(count: number): Promise<IJob[]> {
    return await this.getJobsWithoutDetail(count)
  }

  private async getJobDetailElement(job: IJob): Promise<Locator> {
    if (!job.url) {
      throw new Error('Url not found...')
    }

    await this.page.goto(job.url, { waitUntil: WAIT_UNTIL })
    const mainElement = this.page.locator(DETAIL_ELEMENT_SELECTOR).first()
    await mainElement.waitFor({ state: 'attached' })

    if ((await mainElement.count()) === 0) {
      throw new Error(`The ${DETAIL_ELEMENT_SELECTOR} selector does not exist!`)
    }

    return mainElement
  }

  private updateJobDetail(
    extractJob: IExtractedJob,
    jobDetail?: ICrawledJobDetail,
  ): ICrawledJobDetail | undefined {
    if (!jobDetail) {
      return undefined
    }

    jobDetail = {
      ...jobDetail,
      description: extractJob.description || undefined,
      category: extractJob.category || undefined,
      gender: extractJob.gender || undefined,
      experience: extractJob.experience || undefined,
      education: extractJob.education || undefined,
      skills: extractJob.skills,
      responsibilities: extractJob.responsibilities,
      requirements: extractJob.requirements,
      preferredQualifications: extractJob.preferredQualifications,
      benefits: extractJob.benefits,
      workMode: extractJob.workMode || undefined,
      visaSponsorship: extractJob.visaSponsorship || undefined,
    }
    return jobDetail
  }

  // NOTE: Angular can keep the search result under a generated state key; look for the result object instead of assuming it is always at the root.
  private findSearchResult(
    state: IIranTalentSearchState | undefined,
  ): IIranTalentSearchState['serverSideSearchResult'] {
    if (!state) {
      return undefined
    }

    if (state.serverSideSearchResult) {
      return state.serverSideSearchResult
    }

    const visited = new WeakSet()

    const walk = (
      node: unknown,
      depth: number,
    ): IIranTalentSearchState['serverSideSearchResult'] => {
      if (!node || typeof node !== 'object' || depth > 6) {
        return undefined
      }

      if (visited.has(node)) {
        return undefined
      }

      visited.add(node)

      const record = node as Record<string, unknown>
      const data = record.data

      if (data && typeof data === 'object') {
        const dataRecord = data as Record<string, unknown>

        if (
          dataRecord.last_page !== undefined ||
          Array.isArray(dataRecord.data) ||
          Array.isArray(record.boosted_positions)
        ) {
          return record
        }
      }

      for (const value of Object.values(record)) {
        const result = walk(value, depth + 1)

        if (result) {
          return result
        }
      }

      return undefined
    }

    return walk(state, 0)
  }

  // NOTE: IranTalent prerenders `script#ng-state` only for non-browser user agents, so a headed run gets the client-rendered shell and every job of the page falls back to the card-level default.
  private async readSearchState(): Promise<IIranTalentSearchState | undefined> {
    if (this.searchStateLoaded) {
      return this.searchState
    }

    this.searchStateLoaded = true
    const stateElement = getElement(this.page, 'script#ng-state').first()

    if (!(await stateElement.count())) {
      this.warnSearchStateFallback('missing')

      return undefined
    }

    try {
      const state = JSON.parse((await stateElement.textContent()) ?? '') as IIranTalentSearchState
      this.searchState = state

      return state
    } catch {
      // NOTE: A malformed payload must not cost the page its jobs, but it must not pass unnoticed either.
      this.warnSearchStateFallback('unreadable')

      return undefined
    }
  }

  private resetSearchState(): void {
    this.searchStateLoaded = false
    this.searchState = undefined
  }

  // INFO: One warning per run is enough, because every following page of the same crawl fails the same way.
  private warnSearchStateFallback(reason: 'missing' | 'unreadable' | 'incomplete'): void {
    if (this.searchStateWarningShown) {
      return
    }

    this.searchStateWarningShown = true
    // eslint-disable-next-line no-console
    console.warn(
      `IranTalent Provider: The search state is ${reason}, so the jobs of this page are stored as full time.`,
      { url: this.page.url() },
    )
  }

  // NOTE: IranTalent also exposes freelance and contract employment types, but the domain has only full time and part time, so the shared mapper stores every non full-time type as part time.
  private async readContractTypes(): Promise<Map<string, EContractType>> {
    const contractTypes = new Map<string, EContractType>()
    const state = await this.readSearchState()
    const serverSideSearchResult = this.findSearchResult(state)

    if (!serverSideSearchResult?.data) {
      this.warnSearchStateFallback('incomplete')

      return contractTypes
    }

    const positions = [
      ...(serverSideSearchResult.data.data ?? []),
      ...(serverSideSearchResult.boosted_positions ?? []),
    ]

    for (const position of positions) {
      const employmentType = position.employment_type?.title_farsi

      if (!position.id || !employmentType) {
        continue
      }

      contractTypes.set(
        String(position.id),
        convertPersianContractTypeToEContractType(employmentType),
      )
    }

    return contractTypes
  }
}
