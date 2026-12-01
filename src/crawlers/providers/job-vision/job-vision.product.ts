import type { Locator, Page } from 'playwright'
import { WAIT_UNTIL } from '../../constants'
import type { IJobProvider } from '../job.model'
import type { ICrawledJobDetail, IExtractedJob, IJob } from '../../../types'
import { EProvider, type ICrawledJob } from '../../../types'
import type { JobParser } from '../../parsers'
import {
  DETAIL_ELEMENT_SELECTOR,
  JOB_ELEMENT_SELECTOR,
  JOB_VISION_RENDER_TIMEOUT,
  JOB_VISION_URL,
  SUMMERY_ELEMENT_SELECTOR,
} from './job-vision.constant'
import { isRecent, randomDelay } from '../../../utilities'
import { toEnglishDigits } from '../../utilities'
import { JobExtractionService, type IJobService } from '../../../services'
import { ECrawlMode, TEHRAN_TIMEZONE } from '../../../constants'
import { JobExtractionApi } from '../../../api'

export class JobVisionProduct implements IJobProvider {
  private lastPage: number = 1
  private currentPage: number = 1
  private mainSummeryElement?: Locator

  constructor(
    private readonly page: Page,
    private readonly parser: JobParser,
    private readonly service: IJobService,
    private readonly mode: ECrawlMode,
  ) {}

  async initializeSummery(): Promise<void> {
    // NOTE: The list is cached in sessionStorage, so `?page=` is ignored unless the cache is cleared on every navigation.
    await this.page.addInitScript('sessionStorage.clear()')
    await this.page.goto(JOB_VISION_URL, { waitUntil: WAIT_UNTIL })
    await this.waitForJobs()
    this.mainSummeryElement = this.getElement(SUMMERY_ELEMENT_SELECTOR)

    this.lastPage = await this.getLastPage()
  }

  private getElement(selector: string): Locator {
    return this.page.locator(selector)
  }

  private async waitForJobs(): Promise<void> {
    try {
      // NOTE: Cards hydrate after the document is ready, so a successful navigation alone does not mean they exist.
      await this.page
        .locator('job-card > a')
        .first()
        .waitFor({ state: 'visible', timeout: JOB_VISION_RENDER_TIMEOUT })
    } catch {
      throw new Error(`Jobvision Provider: Job cards have not been rendered.`)
    }
  }

  private async getLastPage() {
    const totalJobElements = this.getElement('.seo-title').first()

    if (!(await totalJobElements.count())) {
      return 1
    }

    const totalJobsText = (await totalJobElements.textContent()) ?? ''
    // NOTE: `\D` treats Arabic-Indic digits as non-digits, so `.seo-title` must convert before the count is stripped.
    const totalJobs = Number(toEnglishDigits(totalJobsText).replaceAll(/\D/g, ''))

    if (!totalJobs) {
      // eslint-disable-next-line no-console
      console.error(`Jobvision Provider: Couldn't count the total jobs: `, { totalJobsText })
      return 1
    }

    const jobCards = (await this.mainSummeryElement?.locator(JOB_ELEMENT_SELECTOR).count()) ?? 1

    return Math.ceil(totalJobs / jobCards)
  }

  private async goNextPage() {
    if (this.currentPage < this.lastPage) {
      this.currentPage++
      await this.page.goto(`${JOB_VISION_URL}&page=${this.currentPage}`, {
        waitUntil: WAIT_UNTIL,
      })
      await this.waitForJobs()
      this.mainSummeryElement = this.getElement(SUMMERY_ELEMENT_SELECTOR)
    }
  }

  private async getFullJobs(): Promise<ICrawledJob[]> {
    const jobs: ICrawledJob[] = []

    for (let page = 1; page <= this.lastPage; page++) {
      try {
        // eslint-disable-next-line no-console
        console.info(`Jobvision Provider: Fetching page "${page}"`)
        const items = await this.fetchJobs()
        jobs.push(...items)

        if (page === this.lastPage) {
          break
        }

        // eslint-disable-next-line no-console
        console.info(`Jobvision Provider: Fetch has been done.`, {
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
    const latestJob = await this.service.getLatestJobByProvider(EProvider.JOB_VISION)

    let shouldContinue = true
    for (let page = 1; shouldContinue && page <= this.lastPage; page++) {
      try {
        // eslint-disable-next-line no-console
        console.info(`Jobvision Provider: Fetching page "${page}"`)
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
        console.info(`Jobvision Provider: Fetch has been done.`, {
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
    if (!this.mainSummeryElement) {
      throw new Error(`mainElement is required: ${this.mainSummeryElement}`)
    }
    const jobElements = this.mainSummeryElement.locator(JOB_ELEMENT_SELECTOR)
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

    const jobsWithoutDetail = await this.service.getJobsWithoutDetail(EProvider.JOB_VISION, count)
    // eslint-disable-next-line no-console
    console.log(
      `JobVision provider: getJobsWithoutDetail() -> Found ${jobsWithoutDetail.length} jobs without details.`,
    )
    const condition = jobsWithoutDetail.length
    // eslint-disable-next-line no-console
    console.log(`JobVision provider: getJobsWithoutDetail() -> condition: ${condition}`)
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
    const mainElement = this.page.locator(DETAIL_ELEMENT_SELECTOR)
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
      salary: extractJob.salary || undefined,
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
}
