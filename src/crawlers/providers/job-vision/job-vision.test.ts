import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'

import type { Locator, Page } from 'playwright'
import type { JobParser } from '../../parsers'
import type { IJobService } from '../../../services'

import {
  EContractType,
  EProvider,
  EWorkMode,
  EGender,
  EEducationLevel,
  EVisaSponsorship,
  type ICrawledJob,
  type ICrawledJobDetail,
  type IExtractedJob,
  type IJob,
} from '../../../types'

import { ECrawlMode, TEHRAN_TIMEZONE } from '../../../constants'

import { WAIT_UNTIL } from '../../constants'

import {
  DETAIL_ELEMENT_SELECTOR,
  JOB_ELEMENT_SELECTOR,
  JOB_VISION_URL,
  SUMMERY_ELEMENT_SELECTOR,
} from './job-vision.constant'

import { getElement, isRecent, randomDelay, waitForElements } from '../../../utilities'

import { JobVisionProduct } from './job-vision.product'

// --------------------------------------------------
// Hoisted mocks
// --------------------------------------------------

const { extractJobDetailMock } = vi.hoisted(() => ({
  extractJobDetailMock: vi.fn<(content: string) => Promise<IExtractedJob>>(),
}))

// --------------------------------------------------
// Module mocks
// --------------------------------------------------

vi.mock('../../../utilities', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../utilities')>()

  return {
    ...actual,
    getElement: vi.fn(),
    isRecent: vi.fn(),
    randomDelay: vi.fn(),
    waitForElements: vi.fn(),
  }
})

vi.mock('../../../api', () => ({
  JobExtractionApi: class {},
}))

vi.mock('../../../services', () => ({
  JobExtractionService: class {
    extractJobDetail = extractJobDetailMock
  },
}))

const getElementMock = vi.mocked(getElement)
const isRecentMock = vi.mocked(isRecent)
const randomDelayMock = vi.mocked(randomDelay)
const waitForElementsMock = vi.mocked(waitForElements)

// --------------------------------------------------
// Constants
// --------------------------------------------------

const TOTAL_JOBS_SELECTOR = '.seo-title'

const WAIT_JOB_SELECTOR = 'job-card > a'

const JOB_URL = 'https://jobvision.ir/jobs/123'

const POSTED_AT = new Date('2026-01-10T10:00:00Z')

const OLD_POSTED_AT = new Date('2026-01-01T10:00:00Z')

// --------------------------------------------------
// Fixtures
// --------------------------------------------------

const createCrawledJob = (overrides: Partial<ICrawledJob> = {}): ICrawledJob => ({
  title: 'Frontend Developer',
  url: JOB_URL,
  provider: EProvider.JOB_VISION,
  contractType: EContractType.FULL_TIME,
  postedAt: POSTED_AT,
  company: {
    fullName: 'Example Company',
  },
  location: {
    country: 'Iran',
    province: 'Tehran',
  },
  ...overrides,
})

const createJob = (overrides: Partial<IJob> = {}): IJob => ({
  ...createCrawledJob(),
  id: 'job-1',
  detail: undefined,
  createdAt: POSTED_AT,
  updatedAt: POSTED_AT,
  ...overrides,
})

const createJobs = (count: number): IJob[] =>
  Array.from({ length: count }, (_, index) =>
    createJob({
      id: `job-${index + 1}`,
      url: `${JOB_URL}/${index + 1}`,
    }),
  )

const createCrawledJobDetail = (overrides: Partial<ICrawledJobDetail> = {}): ICrawledJobDetail => ({
  applicationUrl: JOB_URL,
  ...overrides,
})

const createExtractedJob = (overrides: Partial<IExtractedJob> = {}): IExtractedJob => ({
  description: 'Frontend developer job description',
  companyDescription: null,
  category: 'Software Engineering',
  salary: {
    raw: '30 - 45 Million Tomans',
  },
  gender: EGender.MAN,
  experience: {
    raw: '3 to 5 years',
    minYears: 3,
    maxYears: 5,
  },
  education: EEducationLevel.BACHELOR,
  skills: ['React', 'TypeScript'],
  responsibilities: ['Develop user interfaces'],
  requirements: ['3 years of experience'],
  preferredQualifications: ['Next.js'],
  benefits: ['Health insurance'],
  workMode: EWorkMode.REMOTE,
  visaSponsorship: EVisaSponsorship.AVAILABLE,
  ...overrides,
})

// --------------------------------------------------
// Locator mocks
// --------------------------------------------------

interface LocatorMockOptions {
  count?: number
  text?: string | null
  innerText?: string
  items?: Locator[]
  children?: Record<string, Locator>
}

const createLocator = ({
  count,
  text = null,
  innerText = '',
  items = [],
  children = {},
}: LocatorMockOptions = {}) => {
  const countMock = vi.fn<Locator['count']>().mockResolvedValue(count ?? items.length)

  const textContentMock = vi.fn<Locator['textContent']>().mockResolvedValue(text)

  const innerTextMock = vi.fn<Locator['innerText']>().mockResolvedValue(innerText)

  const waitForMock = vi.fn<Locator['waitFor']>().mockResolvedValue(undefined)

  const nthMock = vi.fn<Locator['nth']>((index) => {
    const item = items[index]

    if (!item) {
      throw new Error(`Unexpected locator index: ${index}`)
    }

    return item
  })

  const locatorMock = vi.fn<Locator['locator']>((selector) => {
    if (typeof selector !== 'string') {
      throw new Error('Expected a string selector')
    }

    const child = children[selector]

    if (!child) {
      throw new Error(`Unexpected selector: ${selector}`)
    }

    return child
  })

  const firstMock = vi.fn<Locator['first']>()

  const element = {
    count: countMock,
    textContent: textContentMock,
    innerText: innerTextMock,
    waitFor: waitForMock,
    nth: nthMock,
    locator: locatorMock,
    first: firstMock,
  } as unknown as Locator

  firstMock.mockReturnValue(element)

  return {
    element,
    countMock,
    textContentMock,
    innerTextMock,
    waitForMock,
    nthMock,
    locatorMock,
    firstMock,
  }
}

const createSummaryElement = (count: number) => {
  const cards = Array.from({ length: count }, () => createLocator().element)

  const jobElements = createLocator({
    items: cards,
  })

  const summary = createLocator({
    children: {
      [JOB_ELEMENT_SELECTOR]: jobElements.element,
    },
  })

  return {
    ...summary,
    cards,
    jobElements,
  }
}

// --------------------------------------------------
// Tests
// --------------------------------------------------

describe('JobVisionProduct', () => {
  let provider: JobVisionProduct

  let consoleLogSpy: MockInstance<Console['log']>
  let consoleInfoSpy: MockInstance<Console['info']>
  let consoleErrorSpy: MockInstance<Console['error']>

  const page = {
    addInitScript: vi.fn<Page['addInitScript']>(),
    goto: vi.fn<Page['goto']>(),
    locator: vi.fn<Page['locator']>(),
    url: vi.fn<Page['url']>(),
  }

  const parser = {
    parseSummary: vi.fn<JobParser['parseSummary']>(),
    parseDetail: vi.fn<JobParser['parseDetail']>(),
  }

  const service = {
    getLatestJobByProvider: vi.fn<IJobService['getLatestJobByProvider']>(),

    getJobsWithoutDetail: vi.fn<IJobService['getJobsWithoutDetail']>(),

    saveJobDetail: vi.fn<IJobService['saveJobDetail']>(),
  }

  const createProvider = (mode: ECrawlMode = ECrawlMode.FULL): JobVisionProduct =>
    new JobVisionProduct(
      page as unknown as Page,
      parser as unknown as JobParser,
      service as unknown as IJobService,
      mode,
    )

  // ------------------------------------------------
  // Setup helpers
  // ------------------------------------------------

  const setupSummaryPages = (
    pageJobCounts: number[],
    totalJobsOptions: LocatorMockOptions = {},
  ) => {
    const summaries = pageJobCounts.map(createSummaryElement)

    const queue = [...summaries]

    const totalJobs = pageJobCounts.reduce((total, count) => total + count, 0)

    const totalJobsElement = createLocator({
      count: 1,
      text: String(totalJobs),
      ...totalJobsOptions,
    })

    getElementMock.mockImplementation((_page, selector) => {
      if (selector === SUMMERY_ELEMENT_SELECTOR) {
        const summary = queue.shift()

        if (!summary) {
          throw new Error('Summary element not found')
        }

        return summary.element
      }

      if (selector === TOTAL_JOBS_SELECTOR) {
        return totalJobsElement.element
      }

      throw new Error(`Unexpected selector: ${selector}`)
    })

    return {
      summaries,
      totalJobsElement,
    }
  }

  const setupDetailElement = (options: LocatorMockOptions = {}) => {
    const detail = createLocator({
      count: 1,
      innerText: 'Job description content',
      ...options,
    })

    page.locator.mockImplementation((selector) => {
      if (selector !== DETAIL_ELEMENT_SELECTOR) {
        throw new Error('Unexpected detail selector')
      }

      return detail.element
    })

    return detail
  }

  // ------------------------------------------------
  // Lifecycle
  // ------------------------------------------------

  beforeEach(() => {
    vi.resetAllMocks()

    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

    consoleInfoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})

    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    page.goto.mockResolvedValue(null)
    page.url.mockReturnValue(JOB_URL)

    randomDelayMock.mockResolvedValue(undefined)
    waitForElementsMock.mockResolvedValue(undefined)

    isRecentMock.mockReturnValue(true)

    parser.parseSummary.mockResolvedValue(createCrawledJob())

    parser.parseDetail.mockResolvedValue(createCrawledJobDetail())

    service.getLatestJobByProvider.mockResolvedValue(null)
    service.getJobsWithoutDetail.mockResolvedValue([])
    service.saveJobDetail.mockResolvedValue(createJob())

    extractJobDetailMock.mockResolvedValue(createExtractedJob())

    provider = createProvider()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  // ------------------------------------------------
  // initializeSummery
  // ------------------------------------------------

  describe('initializeSummery', () => {
    it('should register a script to clear sessionStorage', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()

      expect(page.addInitScript).toHaveBeenCalledTimes(1)

      expect(page.addInitScript).toHaveBeenCalledWith('sessionStorage.clear()')
    })

    it('should register the init script before navigation', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()

      const initScriptOrder = page.addInitScript.mock.invocationCallOrder[0]

      const navigationOrder = page.goto.mock.invocationCallOrder[0]

      expect(initScriptOrder).toBeLessThan(navigationOrder)
    })

    it('should navigate to the JobVision search page', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()

      expect(page.goto).toHaveBeenCalledTimes(1)

      expect(page.goto).toHaveBeenCalledWith(JOB_VISION_URL, { waitUntil: WAIT_UNTIL })
    })

    it('should wait for job cards', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()

      expect(waitForElementsMock).toHaveBeenCalledWith(page, WAIT_JOB_SELECTOR)
    })

    it('should locate the main summary element', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()

      expect(getElementMock).toHaveBeenCalledWith(page, SUMMERY_ELEMENT_SELECTOR)
    })

    it('should locate the total jobs element', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()

      expect(getElementMock).toHaveBeenCalledWith(page, TOTAL_JOBS_SELECTOR)
    })

    it('should select the first total jobs element', async () => {
      const { totalJobsElement } = setupSummaryPages([1])

      await provider.initializeSummery()

      expect(totalJobsElement.firstMock).toHaveBeenCalledTimes(1)
    })

    it('should propagate addInitScript errors', async () => {
      const error = new Error('Init script failed')

      page.addInitScript.mockRejectedValueOnce(error)

      await expect(provider.initializeSummery()).rejects.toBe(error)

      expect(page.goto).not.toHaveBeenCalled()
    })

    it('should propagate navigation errors', async () => {
      const error = new Error('Navigation failed')

      page.goto.mockRejectedValueOnce(error)

      await expect(provider.initializeSummery()).rejects.toBe(error)

      expect(waitForElementsMock).not.toHaveBeenCalled()
    })

    it('should propagate waitForElements errors', async () => {
      const error = new Error('Job cards not found')

      waitForElementsMock.mockRejectedValueOnce(error)

      await expect(provider.initializeSummery()).rejects.toBe(error)
    })

    it('should propagate summary locator errors', async () => {
      const error = new Error('Summary not found')

      getElementMock.mockImplementationOnce(() => {
        throw error
      })

      await expect(provider.initializeSummery()).rejects.toBe(error)
    })
  })

  // ------------------------------------------------
  // Pagination / getLastPage
  // ------------------------------------------------

  describe('pagination', () => {
    it('should use one page when the total jobs element is missing', async () => {
      setupSummaryPages([3], {
        count: 0,
      })

      await provider.initializeSummery()

      expect(await provider.getJobs()).toHaveLength(3)

      expect(page.goto).toHaveBeenCalledTimes(1)
    })

    it('should not read text when the total jobs element is missing', async () => {
      const { totalJobsElement } = setupSummaryPages([1], { count: 0 })

      await provider.initializeSummery()

      expect(totalJobsElement.textContentMock).not.toHaveBeenCalled()
    })

    it('should calculate the number of pages correctly', async () => {
      setupSummaryPages([2, 2, 2], {
        text: '6 jobs',
      })

      await provider.initializeSummery()

      expect(await provider.getJobs()).toHaveLength(6)

      expect(page.goto).toHaveBeenCalledTimes(3)
    })

    it('should round the number of pages upward', async () => {
      setupSummaryPages([2, 2, 1], {
        text: '5 jobs',
      })

      await provider.initializeSummery()

      expect(await provider.getJobs()).toHaveLength(5)

      expect(page.goto).toHaveBeenCalledTimes(3)
    })

    it('should support English digits', async () => {
      setupSummaryPages([2, 2, 1], {
        text: '5 job opportunities',
      })

      await provider.initializeSummery()

      expect(await provider.getJobs()).toHaveLength(5)

      expect(page.goto).toHaveBeenCalledTimes(3)
    })

    it('should support Persian digits', async () => {
      setupSummaryPages([2, 2, 1], {
        text: '۵ فرصت شغلی',
      })

      await provider.initializeSummery()

      expect(await provider.getJobs()).toHaveLength(5)

      expect(page.goto).toHaveBeenCalledTimes(3)
    })

    it('should support Arabic-Indic digits', async () => {
      setupSummaryPages([2, 2, 1], {
        text: '٥ فرصت شغلی',
      })

      await provider.initializeSummery()

      expect(await provider.getJobs()).toHaveLength(5)

      expect(page.goto).toHaveBeenCalledTimes(3)
    })

    it('should handle thousands separators', async () => {
      setupSummaryPages([500, 500, 200], {
        text: '1,200 jobs',
      })

      await provider.initializeSummery()

      expect(await provider.getJobs()).toHaveLength(1200)

      expect(page.goto).toHaveBeenCalledTimes(3)
    })

    it.each(['', '   ', 'No jobs', '0', '۰', null])(
      'should fall back to one page for invalid total: %s',
      async (text) => {
        setupSummaryPages([2], { text })

        await provider.initializeSummery()

        expect(await provider.getJobs()).toHaveLength(2)

        expect(page.goto).toHaveBeenCalledTimes(1)

        expect(consoleErrorSpy).toHaveBeenCalledWith(
          `Jobvision Provider: Couldn't count the total jobs: `,
          {
            totalJobsText: text ?? '',
          },
        )
      },
    )

    it('should propagate total jobs count errors', async () => {
      const { totalJobsElement } = setupSummaryPages([1])

      const error = new Error('Count failed')

      totalJobsElement.countMock.mockRejectedValueOnce(error)

      await expect(provider.initializeSummery()).rejects.toBe(error)
    })

    it('should propagate total jobs text errors', async () => {
      const { totalJobsElement } = setupSummaryPages([1])

      const error = new Error('Text extraction failed')

      totalJobsElement.textContentMock.mockRejectedValueOnce(error)

      await expect(provider.initializeSummery()).rejects.toBe(error)
    })

    it('should propagate job card count errors', async () => {
      const { summaries } = setupSummaryPages([2])

      const error = new Error('Job card count failed')

      const summary = summaries[0]

      summary.jobElements.countMock.mockRejectedValueOnce(error)

      await expect(provider.initializeSummery()).rejects.toBe(error)
    })
  })

  // ------------------------------------------------
  // getJobs - FULL mode
  // ------------------------------------------------

  describe('getJobs - FULL mode', () => {
    it('should return jobs from a single page', async () => {
      setupSummaryPages([3])

      await provider.initializeSummery()

      const result = await provider.getJobs()

      expect(result).toHaveLength(3)

      expect(parser.parseSummary).toHaveBeenCalledTimes(3)
    })

    it('should return jobs from all pages', async () => {
      setupSummaryPages([3, 3, 2])

      await provider.initializeSummery()

      const result = await provider.getJobs()

      expect(result).toHaveLength(8)

      expect(parser.parseSummary).toHaveBeenCalledTimes(8)
    })

    it('should preserve the order of parsed jobs', async () => {
      setupSummaryPages([2, 1])

      const firstJob = createCrawledJob({
        title: 'First job',
      })

      const secondJob = createCrawledJob({
        title: 'Second job',
      })

      const thirdJob = createCrawledJob({
        title: 'Third job',
      })

      parser.parseSummary
        .mockResolvedValueOnce(firstJob)
        .mockResolvedValueOnce(secondJob)
        .mockResolvedValueOnce(thirdJob)

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([firstJob, secondJob, thirdJob])
    })

    it('should navigate to the correct page URLs', async () => {
      setupSummaryPages([1, 1, 1])

      await provider.initializeSummery()
      await provider.getJobs()

      expect(page.goto).toHaveBeenNthCalledWith(1, JOB_VISION_URL, { waitUntil: WAIT_UNTIL })

      expect(page.goto).toHaveBeenNthCalledWith(2, `${JOB_VISION_URL}&page=2`, {
        waitUntil: WAIT_UNTIL,
      })

      expect(page.goto).toHaveBeenNthCalledWith(3, `${JOB_VISION_URL}&page=3`, {
        waitUntil: WAIT_UNTIL,
      })
    })

    it('should wait for job cards on every page', async () => {
      setupSummaryPages([1, 1, 1])

      await provider.initializeSummery()
      await provider.getJobs()

      expect(waitForElementsMock).toHaveBeenCalledTimes(3)

      expect(waitForElementsMock).toHaveBeenCalledWith(page, WAIT_JOB_SELECTOR)
    })

    it('should locate the summary element on every page', async () => {
      setupSummaryPages([1, 1, 1])

      await provider.initializeSummery()
      await provider.getJobs()

      const summaryCalls = getElementMock.mock.calls.filter(
        ([, selector]) => selector === SUMMERY_ELEMENT_SELECTOR,
      )

      expect(summaryCalls).toHaveLength(3)
    })

    it('should register the init script only once', async () => {
      setupSummaryPages([1, 1, 1])

      await provider.initializeSummery()
      await provider.getJobs()

      expect(page.addInitScript).toHaveBeenCalledTimes(1)
    })

    it('should delay between pages', async () => {
      setupSummaryPages([1, 1, 1])

      await provider.initializeSummery()
      await provider.getJobs()

      expect(randomDelayMock).toHaveBeenCalledTimes(2)

      expect(randomDelayMock).toHaveBeenCalledWith(1_000, 3_000)
    })

    it('should not delay after the final page', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()
      await provider.getJobs()

      expect(randomDelayMock).not.toHaveBeenCalled()
    })

    it('should not retrieve the latest stored job', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()
      await provider.getJobs()

      expect(service.getLatestJobByProvider).not.toHaveBeenCalled()
    })

    it('should not compare publication dates', async () => {
      setupSummaryPages([2])

      await provider.initializeSummery()
      await provider.getJobs()

      expect(isRecentMock).not.toHaveBeenCalled()
    })

    it('should skip jobs that cannot be parsed', async () => {
      setupSummaryPages([3])

      parser.parseSummary
        .mockResolvedValueOnce(createCrawledJob({ title: 'First job' }))
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(createCrawledJob({ title: 'Third job' }))

      await provider.initializeSummery()

      const result = await provider.getJobs()

      expect(result.map((job) => job.title)).toEqual(['First job', 'Third job'])

      expect(consoleErrorSpy).toHaveBeenCalledWith(`Couldn't parse a job: `, {
        page: 1,
        index: 2,
      })
    })

    it('should return an empty array when all jobs fail parsing', async () => {
      setupSummaryPages([3])

      parser.parseSummary.mockResolvedValue(undefined)

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([])

      expect(consoleErrorSpy).toHaveBeenCalledTimes(3)
    })

    it('should return an empty array when no jobs exist', async () => {
      setupSummaryPages([0], {
        count: 0,
      })

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([])

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
    })

    it('should return an empty array before initialization', async () => {
      expect(await provider.getJobs()).toEqual([])

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
    })

    it('should preserve previous jobs when navigation fails', async () => {
      setupSummaryPages([2, 2])

      await provider.initializeSummery()

      page.goto.mockRejectedValueOnce(new Error('Next page failed'))

      expect(await provider.getJobs()).toHaveLength(2)
    })

    it('should preserve previous jobs when waiting for cards fails', async () => {
      setupSummaryPages([2, 2])

      await provider.initializeSummery()

      waitForElementsMock.mockRejectedValueOnce(new Error('Job cards not found'))

      expect(await provider.getJobs()).toHaveLength(2)
    })

    it('should preserve previous jobs when delay fails', async () => {
      setupSummaryPages([2, 2])

      await provider.initializeSummery()

      randomDelayMock.mockRejectedValueOnce(new Error('Delay failed'))

      expect(await provider.getJobs()).toHaveLength(2)

      expect(page.goto).toHaveBeenCalledTimes(1)
    })

    it('should stop crawling when parseSummary rejects', async () => {
      setupSummaryPages([2, 2])

      const error = new Error('Parser failed')

      parser.parseSummary.mockRejectedValueOnce(error)

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([])

      expect(page.goto).toHaveBeenCalledTimes(1)

      expect(consoleErrorSpy).toHaveBeenCalledWith(error)
    })

    it('should log page fetching information', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()
      await provider.getJobs()

      expect(consoleInfoSpy).toHaveBeenCalledWith('JobVision Provider: Fetching page "1"')
    })
  })

  // ------------------------------------------------
  // getJobs - INCREMENTAL mode
  // ------------------------------------------------

  describe('getJobs - INCREMENTAL mode', () => {
    beforeEach(() => {
      provider = createProvider(ECrawlMode.INCREMENTAL)
    })

    it('should retrieve the latest JobVision job', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()
      await provider.getJobs()

      expect(service.getLatestJobByProvider).toHaveBeenCalledTimes(1)

      expect(service.getLatestJobByProvider).toHaveBeenCalledWith(EProvider.JOB_VISION)
    })

    it('should return all jobs when no previous job exists and dates are recent', async () => {
      setupSummaryPages([2, 2])

      service.getLatestJobByProvider.mockResolvedValue(null)

      isRecentMock.mockReturnValue(true)

      await provider.initializeSummery()

      expect(await provider.getJobs()).toHaveLength(4)
    })

    it('should compare publication dates using Tehran timezone', async () => {
      setupSummaryPages([1])

      service.getLatestJobByProvider.mockResolvedValue(
        createJob({
          postedAt: OLD_POSTED_AT,
        }),
      )

      await provider.initializeSummery()
      await provider.getJobs()

      expect(isRecentMock).toHaveBeenCalledWith(POSTED_AT, OLD_POSTED_AT, TEHRAN_TIMEZONE)
    })

    it('should pass undefined when the latest job has no publication date', async () => {
      setupSummaryPages([1])

      service.getLatestJobByProvider.mockResolvedValue(
        createJob({
          postedAt: undefined,
        }),
      )

      await provider.initializeSummery()
      await provider.getJobs()

      expect(isRecentMock).toHaveBeenCalledWith(POSTED_AT, undefined, TEHRAN_TIMEZONE)
    })

    it('should return only recent jobs', async () => {
      setupSummaryPages([2])

      const recentJob = createCrawledJob({
        title: 'Recent job',
        postedAt: POSTED_AT,
      })

      const oldJob = createCrawledJob({
        title: 'Old job',
        postedAt: OLD_POSTED_AT,
      })

      parser.parseSummary.mockResolvedValueOnce(recentJob).mockResolvedValueOnce(oldJob)

      isRecentMock.mockImplementation((date) => date === POSTED_AT)

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([recentJob])
    })

    it('should exclude old jobs', async () => {
      setupSummaryPages([2])

      isRecentMock.mockReturnValue(false)

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([])
    })

    it('should include jobs without publication dates', async () => {
      setupSummaryPages([1])

      const job = createCrawledJob({
        postedAt: undefined,
      })

      parser.parseSummary.mockResolvedValue(job)

      isRecentMock.mockReturnValue(false)

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([job])

      expect(isRecentMock).not.toHaveBeenCalled()
    })

    it('should continue crawling when the last job is recent', async () => {
      setupSummaryPages([1, 1, 1])

      isRecentMock.mockReturnValue(true)

      await provider.initializeSummery()

      expect(await provider.getJobs()).toHaveLength(3)

      expect(parser.parseSummary).toHaveBeenCalledTimes(3)
    })

    it('should stop parsing subsequent pages when the last job is old', async () => {
      setupSummaryPages([2, 2, 2])

      isRecentMock.mockReturnValue(false)

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([])

      expect(parser.parseSummary).toHaveBeenCalledTimes(2)
    })

    it('should currently navigate once more after detecting an old last job', async () => {
      setupSummaryPages([1, 1, 1])

      isRecentMock.mockReturnValue(false)

      await provider.initializeSummery()
      await provider.getJobs()

      expect(page.goto).toHaveBeenCalledTimes(2)

      expect(page.goto).toHaveBeenLastCalledWith(`${JOB_VISION_URL}&page=2`, {
        waitUntil: WAIT_UNTIL,
      })
    })

    it('should continue when the last job has no publication date', async () => {
      setupSummaryPages([1, 1])

      parser.parseSummary.mockResolvedValue(
        createCrawledJob({
          postedAt: undefined,
        }),
      )

      await provider.initializeSummery()

      expect(await provider.getJobs()).toHaveLength(2)
    })

    it('should stop when all jobs on the current page fail parsing', async () => {
      setupSummaryPages([2, 2])

      parser.parseSummary.mockResolvedValue(undefined)

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([])

      expect(parser.parseSummary).toHaveBeenCalledTimes(2)
    })

    it('should currently delay even on the final page', async () => {
      setupSummaryPages([1])

      await provider.initializeSummery()
      await provider.getJobs()

      expect(randomDelayMock).toHaveBeenCalledTimes(1)
    })

    it('should return an empty array when no jobs exist', async () => {
      setupSummaryPages([0], {
        count: 0,
      })

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([])
    })

    it('should return an empty array before initialization', async () => {
      expect(await provider.getJobs()).toEqual([])

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
    })

    it('should preserve recent jobs when navigation fails', async () => {
      setupSummaryPages([2, 2])

      await provider.initializeSummery()

      page.goto.mockRejectedValueOnce(new Error('Navigation failed'))

      expect(await provider.getJobs()).toHaveLength(2)
    })

    it('should preserve recent jobs when delay fails', async () => {
      setupSummaryPages([2, 2])

      await provider.initializeSummery()

      randomDelayMock.mockRejectedValueOnce(new Error('Delay failed'))

      expect(await provider.getJobs()).toHaveLength(2)
    })

    it('should handle date comparison errors', async () => {
      setupSummaryPages([1])

      const error = new Error('Date comparison failed')

      isRecentMock.mockImplementationOnce(() => {
        throw error
      })

      await provider.initializeSummery()

      expect(await provider.getJobs()).toEqual([])

      expect(consoleErrorSpy).toHaveBeenCalledWith(error)
    })

    it('should propagate errors from the latest job service', async () => {
      setupSummaryPages([1])

      const error = new Error('Database failed')

      service.getLatestJobByProvider.mockRejectedValueOnce(error)

      await provider.initializeSummery()

      await expect(provider.getJobs()).rejects.toBe(error)
    })
  })

  // ------------------------------------------------
  // getJobsByCount
  // ------------------------------------------------

  describe('getJobsByCount', () => {
    it.each([1, 2, 3, 5, 10])('should return %i jobs', async (count) => {
      setupSummaryPages([10])

      await provider.initializeSummery()

      const result = await provider.getJobsByCount(count)

      expect(result).toHaveLength(count)

      expect(parser.parseSummary).toHaveBeenCalledTimes(count)
    })

    it('should not navigate to another page', async () => {
      setupSummaryPages([5, 5])

      await provider.initializeSummery()
      await provider.getJobsByCount(3)

      expect(page.goto).toHaveBeenCalledTimes(1)
    })

    it('should not delay between jobs', async () => {
      setupSummaryPages([5])

      await provider.initializeSummery()
      await provider.getJobsByCount(3)

      expect(randomDelayMock).not.toHaveBeenCalled()
    })

    it('should not count job elements again when count is provided', async () => {
      const { summaries } = setupSummaryPages([5])

      await provider.initializeSummery()

      const summary = summaries[0]

      summary.jobElements.countMock.mockClear()

      await provider.getJobsByCount(3)

      expect(summary.jobElements.countMock).not.toHaveBeenCalled()
    })

    it('should pass the correct card locators to the parser', async () => {
      const { summaries } = setupSummaryPages([3])

      await provider.initializeSummery()
      await provider.getJobsByCount(3)

      const summary = summaries[0]

      expect(parser.parseSummary).toHaveBeenCalledTimes(3)

      summary.cards.forEach((card, index) => {
        expect(parser.parseSummary).toHaveBeenNthCalledWith(index + 1, card)
      })
    })

    it('should skip unparseable jobs', async () => {
      setupSummaryPages([3])

      parser.parseSummary
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(createCrawledJob())
        .mockResolvedValueOnce(undefined)

      await provider.initializeSummery()

      expect(await provider.getJobsByCount(3)).toHaveLength(1)
    })

    it('should return an empty array when every job is unparseable', async () => {
      setupSummaryPages([3])

      parser.parseSummary.mockResolvedValue(undefined)

      await provider.initializeSummery()

      expect(await provider.getJobsByCount(3)).toEqual([])
    })

    it('should reject when count is zero', async () => {
      setupSummaryPages([3])

      await provider.initializeSummery()

      await expect(provider.getJobsByCount(0)).rejects.toThrow('No job elements found.')
    })

    it('should reject when count is NaN', async () => {
      setupSummaryPages([3])

      await provider.initializeSummery()

      await expect(provider.getJobsByCount(Number.NaN)).rejects.toThrow('No job elements found.')
    })

    it('should currently return an empty array for negative counts', async () => {
      setupSummaryPages([3])

      await provider.initializeSummery()

      expect(await provider.getJobsByCount(-1)).toEqual([])
    })

    it('should currently round fractional counts upward through iteration', async () => {
      setupSummaryPages([5])

      await provider.initializeSummery()

      expect(await provider.getJobsByCount(2.5)).toHaveLength(3)
    })

    it('should reject when the provider is not initialized', async () => {
      await expect(provider.getJobsByCount(3)).rejects.toThrow('mainSummeryElement is required')
    })

    it('should propagate parser errors', async () => {
      setupSummaryPages([3])

      const error = new Error('Parser failed')

      parser.parseSummary.mockRejectedValueOnce(error)

      await provider.initializeSummery()

      await expect(provider.getJobsByCount(3)).rejects.toBe(error)
    })
  })

  // ------------------------------------------------
  // getJobsWithoutDetail
  // ------------------------------------------------

  describe('getJobsWithoutDetail', () => {
    // ----------------------------------------------
    // Service interaction
    // ----------------------------------------------

    describe('service interaction', () => {
      it('should retrieve JobVision jobs without details', async () => {
        await provider.getJobsWithoutDetail()

        expect(service.getJobsWithoutDetail).toHaveBeenCalledTimes(1)

        expect(service.getJobsWithoutDetail).toHaveBeenCalledWith(EProvider.JOB_VISION, undefined)
      })

      it('should forward the requested count to the service', async () => {
        await provider.getJobsWithoutDetail(5)

        expect(service.getJobsWithoutDetail).toHaveBeenCalledWith(EProvider.JOB_VISION, 5)
      })

      it('should return the original jobs array', async () => {
        const jobs = createJobs(2)

        service.getJobsWithoutDetail.mockResolvedValue(jobs)

        setupDetailElement()

        const result = await provider.getJobsWithoutDetail()

        expect(result).toBe(jobs)
      })

      it('should process every returned job', async () => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(5))

        setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(page.goto).toHaveBeenCalledTimes(5)

        expect(extractJobDetailMock).toHaveBeenCalledTimes(5)

        expect(parser.parseDetail).toHaveBeenCalledTimes(5)

        expect(service.saveJobDetail).toHaveBeenCalledTimes(5)
      })

      it('should not process jobs when the service returns an empty array', async () => {
        expect(await provider.getJobsWithoutDetail()).toEqual([])

        expect(page.goto).not.toHaveBeenCalled()

        expect(extractJobDetailMock).not.toHaveBeenCalled()

        expect(parser.parseDetail).not.toHaveBeenCalled()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should not require summary initialization', async () => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(1))

        setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledTimes(1)

        expect(page.addInitScript).not.toHaveBeenCalled()
      })

      it('should propagate service errors', async () => {
        const error = new Error('Database failed')

        service.getJobsWithoutDetail.mockRejectedValueOnce(error)

        await expect(provider.getJobsWithoutDetail()).rejects.toBe(error)
      })
    })

    // ----------------------------------------------
    // Navigation and DOM extraction
    // ----------------------------------------------

    describe('navigation and extraction', () => {
      beforeEach(() => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(1))
      })

      it('should navigate to the job URL', async () => {
        setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(page.goto).toHaveBeenCalledTimes(1)

        expect(page.goto).toHaveBeenCalledWith(`${JOB_URL}/1`, { waitUntil: WAIT_UNTIL })
      })

      it('should locate the job detail element', async () => {
        setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(page.locator).toHaveBeenCalledWith(DETAIL_ELEMENT_SELECTOR)
      })

      it('should not select only the first matching detail element', async () => {
        const detail = setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(detail.firstMock).not.toHaveBeenCalled()
      })

      it('should wait for the detail element to be attached', async () => {
        const detail = setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(detail.waitForMock).toHaveBeenCalledWith({
          state: 'attached',
        })
      })

      it('should verify that the detail element exists', async () => {
        const detail = setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(detail.countMock).toHaveBeenCalledTimes(1)
      })

      it('should extract the job description text', async () => {
        const detail = setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(detail.innerTextMock).toHaveBeenCalledTimes(1)
      })

      it('should send the description to the extraction service', async () => {
        setupDetailElement({
          innerText: 'Looking for a React developer',
        })

        await provider.getJobsWithoutDetail()

        expect(extractJobDetailMock).toHaveBeenCalledWith('Looking for a React developer')
      })

      it('should pass the detail element and stored job URL to the parser', async () => {
        const detail = setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(parser.parseDetail).toHaveBeenCalledWith(detail.element, `${JOB_URL}/1`)
      })

      it('should use the stored job URL instead of the redirected page URL', async () => {
        const detail = setupDetailElement()

        page.url.mockReturnValue('https://example.com/redirected')

        await provider.getJobsWithoutDetail()

        expect(parser.parseDetail).toHaveBeenCalledWith(detail.element, `${JOB_URL}/1`)
      })

      it('should call the extraction service before the detail parser', async () => {
        setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(extractJobDetailMock.mock.invocationCallOrder[0]).toBeLessThan(
          parser.parseDetail.mock.invocationCallOrder[0],
        )
      })
    })

    // ----------------------------------------------
    // Job detail merging
    // ----------------------------------------------

    describe('job detail merging', () => {
      beforeEach(() => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(1))

        setupDetailElement()
      })

      it('should merge parsed details with extracted AI data', async () => {
        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledTimes(1)

        expect(service.saveJobDetail).toHaveBeenCalledWith('job-1', {
          applicationUrl: JOB_URL,
          description: 'Frontend developer job description',
          category: 'Software Engineering',
          salary: {
            raw: '30 - 45 Million Tomans',
          },
          gender: EGender.MAN,
          experience: {
            raw: '3 to 5 years',
            minYears: 3,
            maxYears: 5,
          },
          education: EEducationLevel.BACHELOR,
          skills: ['React', 'TypeScript'],
          responsibilities: ['Develop user interfaces'],
          requirements: ['3 years of experience'],
          preferredQualifications: ['Next.js'],
          benefits: ['Health insurance'],
          workMode: EWorkMode.REMOTE,
          visaSponsorship: EVisaSponsorship.AVAILABLE,
        })
      })

      it('should preserve the parsed application URL', async () => {
        const applicationUrl = 'https://example.com/apply'

        parser.parseDetail.mockResolvedValue(createCrawledJobDetail({ applicationUrl }))

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({ applicationUrl }),
        )
      })

      it('should use the salary extracted by AI', async () => {
        const salary = {
          raw: '50 Million Tomans',
        }

        extractJobDetailMock.mockResolvedValue(createExtractedJob({ salary }))

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({ salary }),
        )
      })

      it('should override the salary extracted by the parser', async () => {
        parser.parseDetail.mockResolvedValue(
          createCrawledJobDetail({
            salary: {
              raw: '20 Million Tomans',
            },
          }),
        )

        extractJobDetailMock.mockResolvedValue(
          createExtractedJob({
            salary: {
              raw: '50 Million Tomans',
            },
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            salary: {
              raw: '50 Million Tomans',
            },
          }),
        )
      })

      it('should use the experience extracted by AI', async () => {
        const experience = {
          raw: '5 to 8 years',
          minYears: 5,
          maxYears: 8,
        }

        extractJobDetailMock.mockResolvedValue(createExtractedJob({ experience }))

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({ experience }),
        )
      })

      it('should override the parsed category', async () => {
        parser.parseDetail.mockResolvedValue(
          createCrawledJobDetail({
            category: 'Frontend',
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            category: 'Software Engineering',
          }),
        )
      })

      it('should override the parsed gender', async () => {
        parser.parseDetail.mockResolvedValue(
          createCrawledJobDetail({
            gender: EGender.WOMAN,
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            gender: EGender.MAN,
          }),
        )
      })

      it('should override the parsed education level', async () => {
        parser.parseDetail.mockResolvedValue(
          createCrawledJobDetail({
            education: EEducationLevel.MASTER,
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            education: EEducationLevel.BACHELOR,
          }),
        )
      })

      it('should override the parsed skills', async () => {
        parser.parseDetail.mockResolvedValue(
          createCrawledJobDetail({
            skills: ['JavaScript'],
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            skills: ['React', 'TypeScript'],
          }),
        )
      })

      it('should override the parsed work mode', async () => {
        parser.parseDetail.mockResolvedValue(
          createCrawledJobDetail({
            workMode: EWorkMode.ONSITE,
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            workMode: EWorkMode.REMOTE,
          }),
        )
      })

      it('should override the parsed visa sponsorship', async () => {
        parser.parseDetail.mockResolvedValue(
          createCrawledJobDetail({
            visaSponsorship: EVisaSponsorship.NOT_AVAILABLE,
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            visaSponsorship: EVisaSponsorship.AVAILABLE,
          }),
        )
      })

      it('should convert empty descriptions to undefined', async () => {
        extractJobDetailMock.mockResolvedValue(
          createExtractedJob({
            description: '',
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            description: undefined,
          }),
        )
      })

      it('should convert missing optional AI fields to undefined', async () => {
        extractJobDetailMock.mockResolvedValue(
          createExtractedJob({
            description: undefined,
            category: undefined,
            salary: undefined,
            gender: undefined,
            experience: undefined,
            education: undefined,
            workMode: undefined,
            visaSponsorship: undefined,
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            description: undefined,
            category: undefined,
            salary: undefined,
            gender: undefined,
            experience: undefined,
            education: undefined,
            workMode: undefined,
            visaSponsorship: undefined,
          }),
        )
      })

      it('should currently discard parsed salary when AI salary is missing', async () => {
        parser.parseDetail.mockResolvedValue(
          createCrawledJobDetail({
            salary: {
              raw: '30 Million Tomans',
            },
          }),
        )

        extractJobDetailMock.mockResolvedValue(
          createExtractedJob({
            salary: undefined,
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            salary: undefined,
          }),
        )
      })

      it('should preserve empty extracted arrays', async () => {
        extractJobDetailMock.mockResolvedValue(
          createExtractedJob({
            skills: [],
            responsibilities: [],
            requirements: [],
            preferredQualifications: [],
            benefits: [],
          }),
        )

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({
            skills: [],
            responsibilities: [],
            requirements: [],
            preferredQualifications: [],
            benefits: [],
          }),
        )
      })

      it('should not mutate the parsed detail object', async () => {
        const detail = createCrawledJobDetail({
          skills: ['JavaScript'],
          salary: {
            raw: '20 Million Tomans',
          },
        })

        const original = structuredClone(detail)

        parser.parseDetail.mockResolvedValue(detail)

        await provider.getJobsWithoutDetail()

        expect(detail).toEqual(original)
      })

      it('should not save when the detail parser returns undefined', async () => {
        parser.parseDetail.mockResolvedValue(undefined)

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should save details using the correct job IDs', async () => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(3))

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledTimes(3)

        expect(service.saveJobDetail).toHaveBeenNthCalledWith(1, 'job-1', expect.anything())

        expect(service.saveJobDetail).toHaveBeenNthCalledWith(2, 'job-2', expect.anything())

        expect(service.saveJobDetail).toHaveBeenNthCalledWith(3, 'job-3', expect.anything())
      })
    })

    // ----------------------------------------------
    // Error handling
    // ----------------------------------------------

    describe('error handling', () => {
      beforeEach(() => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(1))
      })

      it('should handle missing job URLs', async () => {
        service.getJobsWithoutDetail.mockResolvedValue([createJob({ url: '' })])

        await provider.getJobsWithoutDetail()

        expect(page.goto).not.toHaveBeenCalled()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should handle navigation errors', async () => {
        page.goto.mockRejectedValueOnce(new Error('Navigation failed'))

        await provider.getJobsWithoutDetail()

        expect(extractJobDetailMock).not.toHaveBeenCalled()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should handle locator errors', async () => {
        page.locator.mockImplementationOnce(() => {
          throw new Error('Locator failed')
        })

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should handle waitFor errors', async () => {
        const detail = setupDetailElement()

        detail.waitForMock.mockRejectedValueOnce(new Error('Element timeout'))

        await provider.getJobsWithoutDetail()

        expect(detail.innerTextMock).not.toHaveBeenCalled()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should handle missing detail elements', async () => {
        setupDetailElement({
          count: 0,
        })

        await provider.getJobsWithoutDetail()

        expect(extractJobDetailMock).not.toHaveBeenCalled()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should handle detail count errors', async () => {
        const detail = setupDetailElement()

        detail.countMock.mockRejectedValueOnce(new Error('Count failed'))

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should handle description extraction errors', async () => {
        const detail = setupDetailElement()

        detail.innerTextMock.mockRejectedValueOnce(new Error('Text extraction failed'))

        await provider.getJobsWithoutDetail()

        expect(extractJobDetailMock).not.toHaveBeenCalled()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should handle AI extraction errors', async () => {
        setupDetailElement()

        extractJobDetailMock.mockRejectedValueOnce(new Error('fetch failed'))

        await provider.getJobsWithoutDetail()

        expect(parser.parseDetail).not.toHaveBeenCalled()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should handle detail parser errors', async () => {
        setupDetailElement()

        parser.parseDetail.mockRejectedValueOnce(new Error('Detail parsing failed'))

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
      })

      it('should handle save errors', async () => {
        setupDetailElement()

        service.saveJobDetail.mockRejectedValueOnce(new Error('Save failed'))

        await expect(provider.getJobsWithoutDetail()).resolves.toHaveLength(1)
      })

      it('should continue processing after a navigation error', async () => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(3))

        setupDetailElement()

        page.goto.mockRejectedValueOnce(new Error('First job navigation failed'))

        const result = await provider.getJobsWithoutDetail()

        expect(result).toHaveLength(3)

        expect(service.saveJobDetail).toHaveBeenCalledTimes(2)

        expect(service.saveJobDetail).toHaveBeenNthCalledWith(1, 'job-2', expect.anything())
      })

      it('should continue processing after an AI extraction error', async () => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(3))

        setupDetailElement()

        extractJobDetailMock.mockRejectedValueOnce(new Error('fetch failed'))

        await provider.getJobsWithoutDetail()

        expect(extractJobDetailMock).toHaveBeenCalledTimes(3)

        expect(service.saveJobDetail).toHaveBeenCalledTimes(2)
      })

      it('should continue processing after a parser error', async () => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(3))

        setupDetailElement()

        parser.parseDetail.mockRejectedValueOnce(new Error('Parser failed'))

        await provider.getJobsWithoutDetail()

        expect(parser.parseDetail).toHaveBeenCalledTimes(3)

        expect(service.saveJobDetail).toHaveBeenCalledTimes(2)
      })

      it('should continue processing after a save error', async () => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(3))

        setupDetailElement()

        service.saveJobDetail.mockRejectedValueOnce(new Error('First save failed'))

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledTimes(3)
      })

      it('should log the original processing error', async () => {
        setupDetailElement()

        const error = new Error('fetch failed')

        extractJobDetailMock.mockRejectedValueOnce(error)

        await provider.getJobsWithoutDetail()

        expect(consoleLogSpy).toHaveBeenCalledWith(
          'jobinja provider: getJobsWithoutDetail() -> error:',
          { error },
        )
      })
    })
  })

  // ------------------------------------------------
  // getJobsWithoutDetailByCount
  // ------------------------------------------------

  describe('getJobsWithoutDetailByCount', () => {
    it.each([1, 3, 5, 10])('should forward count %i to the service', async (count) => {
      await provider.getJobsWithoutDetailByCount(count)

      expect(service.getJobsWithoutDetail).toHaveBeenCalledTimes(1)

      expect(service.getJobsWithoutDetail).toHaveBeenCalledWith(EProvider.JOB_VISION, count)
    })

    it('should process the jobs returned by the service', async () => {
      service.getJobsWithoutDetail.mockResolvedValue(createJobs(3))

      setupDetailElement()

      const result = await provider.getJobsWithoutDetailByCount(3)

      expect(result).toHaveLength(3)

      expect(service.saveJobDetail).toHaveBeenCalledTimes(3)
    })

    it('should return an empty array when no jobs exist', async () => {
      expect(await provider.getJobsWithoutDetailByCount(5)).toEqual([])
    })

    it('should propagate service errors', async () => {
      const error = new Error('Database failed')

      service.getJobsWithoutDetail.mockRejectedValueOnce(error)

      await expect(provider.getJobsWithoutDetailByCount(3)).rejects.toBe(error)
    })
  })
})
