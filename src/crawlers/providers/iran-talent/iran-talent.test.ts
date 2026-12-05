import { beforeEach, describe, expect, it, vi, afterEach, type MockInstance } from 'vitest'
import type { Page, Locator } from 'playwright'
import type { IJobService } from '../../../services'
import {
  EContractType,
  EProvider,
  EWorkMode,
  type ICrawledJob,
  type ICrawledJobDetail,
  type IExtractedJob,
  type IJob,
} from '../../../types'
import { getElement, isRecent, randomDelay, waitForElements } from '../../../utilities'
import { ECrawlJobMode, ECrawlMode, TEHRAN_TIMEZONE } from '../../../constants'
import { WAIT_UNTIL } from '../../constants'
import { IranTalentParser, JobParser } from '../../parsers'
import type { IJobProvider } from '../job.model'
import { IranTalentCreator } from './iran-talent.creator'
import { IranTalentProduct } from './iran-talent.product'
import {
  DETAIL_ELEMENT_SELECTOR,
  IRAN_TALENT_URL,
  JOB_ELEMENT_SELECTOR,
  SUMMARY_ELEMENT_SELECTOR,
} from './iran-talent.constant'

// --------------------------------------------------
// Hoisted mocks
// --------------------------------------------------

const {
  iranTalentParserConstructorMock,
  jobParserConstructorMock,
  iranTalentProductConstructorMock,
  initializeSummaryMock,
} = vi.hoisted(() => ({
  iranTalentParserConstructorMock: vi.fn(),
  jobParserConstructorMock: vi.fn(),
  iranTalentProductConstructorMock: vi.fn(),
  initializeSummaryMock: vi.fn<() => Promise<void>>(),
}))

// --------------------------------------------------
// Module mocks
// --------------------------------------------------

vi.mock('../../parsers', () => ({
  IranTalentParser: class {
    constructor() {
      iranTalentParserConstructorMock()
    }
  },

  JobParser: class {
    constructor(strategy: unknown) {
      jobParserConstructorMock(strategy)
    }
  },
}))

vi.mock('./iran-talent.product', () => ({
  IranTalentProduct: class {
    constructor(...args: unknown[]) {
      iranTalentProductConstructorMock(...args)
    }

    initializeSummary = initializeSummaryMock
  },
}))

// --------------------------------------------------
// Testable creator
// --------------------------------------------------

class TestableIranTalentCreator extends IranTalentCreator {
  public create(page: Page): Promise<IJobProvider> {
    return this.createProvider(page)
  }

  public getJobMode(): ECrawlJobMode {
    return this.jobMode
  }

  public getCrawlMode(): ECrawlMode {
    return this.crawlMode
  }
}

// --------------------------------------------------
// Tests
// --------------------------------------------------

describe('IranTalentCreator', () => {
  const page = {} as Page
  const service = {} as IJobService

  let creator: TestableIranTalentCreator

  beforeEach(() => {
    vi.resetAllMocks()

    initializeSummaryMock.mockResolvedValue(undefined)

    creator = new TestableIranTalentCreator(service)
  })

  // ------------------------------------------------
  // Constructor
  // ------------------------------------------------

  describe('constructor', () => {
    it('should use SUMMARY as the default job mode', () => {
      expect(creator.getJobMode()).toBe(ECrawlJobMode.SUMMARY)
    })

    it('should use INCREMENTAL as the default crawl mode', () => {
      expect(creator.getCrawlMode()).toBe(ECrawlMode.INCREMENTAL)
    })

    it('should accept a custom job mode', () => {
      creator = new TestableIranTalentCreator(service, ECrawlJobMode.DETAIL)

      expect(creator.getJobMode()).toBe(ECrawlJobMode.DETAIL)
    })

    it('should accept a custom crawl mode', () => {
      creator = new TestableIranTalentCreator(service, ECrawlJobMode.SUMMARY, ECrawlMode.FULL)

      expect(creator.getCrawlMode()).toBe(ECrawlMode.FULL)
    })
  })

  // ------------------------------------------------
  // Provider creation
  // ------------------------------------------------

  describe('createProvider', () => {
    it('should create an IranTalentParser strategy', async () => {
      await creator.create(page)

      expect(iranTalentParserConstructorMock).toHaveBeenCalledTimes(1)
    })

    it('should create a JobParser context', async () => {
      await creator.create(page)

      expect(jobParserConstructorMock).toHaveBeenCalledTimes(1)
    })

    it('should inject IranTalentParser into JobParser', async () => {
      await creator.create(page)

      expect(jobParserConstructorMock).toHaveBeenCalledWith(expect.any(IranTalentParser))
    })

    it('should create an IranTalentProduct', async () => {
      const result = await creator.create(page)

      expect(result).toBeInstanceOf(IranTalentProduct)

      expect(iranTalentProductConstructorMock).toHaveBeenCalledTimes(1)
    })

    it('should inject the correct dependencies into the product', async () => {
      await creator.create(page)

      expect(iranTalentProductConstructorMock).toHaveBeenCalledWith(
        page,
        expect.any(JobParser),
        service,
        ECrawlMode.INCREMENTAL,
      )
    })

    it('should pass FULL crawl mode to the product', async () => {
      creator = new TestableIranTalentCreator(service, ECrawlJobMode.SUMMARY, ECrawlMode.FULL)

      await creator.create(page)

      expect(iranTalentProductConstructorMock).toHaveBeenCalledWith(
        page,
        expect.any(JobParser),
        service,
        ECrawlMode.FULL,
      )
    })

    it('should create a new provider on each call', async () => {
      const first = await creator.create(page)
      const second = await creator.create(page)

      expect(first).not.toBe(second)

      expect(iranTalentProductConstructorMock).toHaveBeenCalledTimes(2)
    })

    it('should create a new parser strategy on each call', async () => {
      await creator.create(page)
      await creator.create(page)

      expect(iranTalentParserConstructorMock).toHaveBeenCalledTimes(2)

      expect(jobParserConstructorMock).toHaveBeenCalledTimes(2)
    })
  })

  // ------------------------------------------------
  // Summary mode
  // ------------------------------------------------

  describe('SUMMARY mode', () => {
    it('should initialize the provider in summary mode', async () => {
      await creator.create(page)

      expect(initializeSummaryMock).toHaveBeenCalledTimes(1)
    })

    it('should initialize the provider in FULL summary mode', async () => {
      creator = new TestableIranTalentCreator(service, ECrawlJobMode.SUMMARY, ECrawlMode.FULL)

      await creator.create(page)

      expect(initializeSummaryMock).toHaveBeenCalledTimes(1)
    })

    it('should wait for initialization before returning the provider', async () => {
      let completeInitialization: () => void = () => {}

      initializeSummaryMock.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            completeInitialization = resolve
          }),
      )

      const onResolved = vi.fn()

      const promise = creator.create(page).then(onResolved)

      await Promise.resolve()

      expect(onResolved).not.toHaveBeenCalled()

      completeInitialization()

      await promise

      expect(onResolved).toHaveBeenCalledWith(expect.any(IranTalentProduct))
    })

    it('should propagate initialization errors', async () => {
      const error = new Error('Initialization failed')

      initializeSummaryMock.mockRejectedValueOnce(error)

      await expect(creator.create(page)).rejects.toBe(error)
    })
  })

  // ------------------------------------------------
  // Detail mode
  // ------------------------------------------------

  describe('DETAIL mode', () => {
    beforeEach(() => {
      creator = new TestableIranTalentCreator(service, ECrawlJobMode.DETAIL, ECrawlMode.INCREMENTAL)
    })

    it('should create a provider in detail mode', async () => {
      const result = await creator.create(page)

      expect(result).toBeInstanceOf(IranTalentProduct)
    })

    it('should not initialize summary in detail mode', async () => {
      await creator.create(page)

      expect(initializeSummaryMock).not.toHaveBeenCalled()
    })

    it('should still create the parser in detail mode', async () => {
      await creator.create(page)

      expect(iranTalentParserConstructorMock).toHaveBeenCalledTimes(1)

      expect(jobParserConstructorMock).toHaveBeenCalledTimes(1)
    })

    it('should pass FULL crawl mode in detail mode', async () => {
      creator = new TestableIranTalentCreator(service, ECrawlJobMode.DETAIL, ECrawlMode.FULL)

      await creator.create(page)

      expect(iranTalentProductConstructorMock).toHaveBeenCalledWith(
        page,
        expect.any(JobParser),
        service,
        ECrawlMode.FULL,
      )

      expect(initializeSummaryMock).not.toHaveBeenCalled()
    })
  })
})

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

const PAGINATION_SELECTOR = 'button.page-number'

const POSTED_AT = new Date('2026-01-10T10:00:00Z')

const OLD_POSTED_AT = new Date('2026-01-01T10:00:00Z')

const JOB_URL = 'https://www.irantalent.com/job/example/123'

// --------------------------------------------------
// Fixtures
// --------------------------------------------------

const createCrawledJob = (overrides: Partial<ICrawledJob> = {}): ICrawledJob => ({
  title: 'Frontend Developer',
  url: JOB_URL,
  provider: EProvider.IRAN_TALENT,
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
  salary: {
    raw: '30 - 45 Million Tomans',
  },
  ...overrides,
})

const createExtractedJob = (overrides: Partial<IExtractedJob> = {}): IExtractedJob => ({
  description: 'Frontend developer job description',
  companyDescription: null,
  category: null,
  gender: null,
  experience: null,
  education: null,
  salary: null,
  skills: ['React', 'TypeScript'],
  responsibilities: ['Develop user interfaces'],
  requirements: ['3 years of experience'],
  preferredQualifications: ['Next.js'],
  benefits: ['Health insurance'],
  workMode: EWorkMode.REMOTE,
  visaSponsorship: null,
  ...overrides,
})

// --------------------------------------------------
// Locator mocks
// --------------------------------------------------

interface LocatorMockOptions {
  count?: number
  texts?: string[]
  text?: string | null
  innerText?: string
  items?: Locator[]
  children?: Record<string, Locator>
}

const createLocator = ({
  count,
  texts = [],
  text = null,
  innerText = '',
  items = [],
  children = {},
}: LocatorMockOptions = {}) => {
  const countMock = vi.fn<Locator['count']>().mockResolvedValue(count ?? items.length)

  const allTextContentsMock = vi.fn<Locator['allTextContents']>().mockResolvedValue(texts)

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
    allTextContents: allTextContentsMock,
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
    allTextContentsMock,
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

const createPaginationElement = (labels: string[]) =>
  createLocator({
    count: labels.length,
    texts: labels,
  })

// --------------------------------------------------
// Tests
// --------------------------------------------------

describe('IranTalentProduct', () => {
  let provider: IranTalentProduct

  let consoleLogSpy: MockInstance<Console['log']>
  let consoleInfoSpy: MockInstance<Console['info']>
  let consoleErrorSpy: MockInstance<Console['error']>

  const page = {
    goto: vi.fn<Page['goto']>(),
    locator: vi.fn<Page['locator']>(),
    url: vi.fn<Page['url']>(),
  }

  const parser = {
    parseSummary: vi.fn<JobParser['parseSummary']>(),
    parseDetail: vi.fn<JobParser['parseDetail']>(),
    setParser: vi.fn<JobParser['setParser']>(),
  }

  const service = {
    getLatestJobByProvider: vi.fn<IJobService['getLatestJobByProvider']>(),

    getJobsWithoutDetail: vi.fn<IJobService['getJobsWithoutDetail']>(),

    saveJobDetail: vi.fn<IJobService['saveJobDetail']>(),
  }

  const createProvider = (mode: ECrawlMode = ECrawlMode.FULL): IranTalentProduct =>
    new IranTalentProduct(
      page as unknown as Page,
      parser as unknown as JobParser,
      service as unknown as IJobService,
      mode,
    )

  const setupSummaryPages = (pageJobCounts: number[], labels?: string[]) => {
    const summaries = pageJobCounts.map(createSummaryElement)

    const queue = [...summaries]

    const pagination = createPaginationElement(
      labels ?? Array.from({ length: pageJobCounts.length }, (_, index) => String(index + 1)),
    )

    getElementMock.mockImplementation((_page, selector) => {
      if (selector === SUMMARY_ELEMENT_SELECTOR) {
        const summary = queue.shift()

        if (!summary) {
          throw new Error('Summary element not found')
        }

        return summary.element
      }

      if (selector === PAGINATION_SELECTOR) {
        return pagination.element
      }

      throw new Error(`Unexpected selector: ${selector}`)
    })

    return {
      summaries,
      pagination,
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
  // initializeSummary
  // ------------------------------------------------

  describe('initializeSummary', () => {
    it('should navigate to the IranTalent search page', async () => {
      setupSummaryPages([1])

      await provider.initializeSummary()

      expect(page.goto).toHaveBeenCalledExactlyOnceWith(IRAN_TALENT_URL, { waitUntil: WAIT_UNTIL })
    })

    it('should wait for job elements', async () => {
      setupSummaryPages([1])

      await provider.initializeSummary()

      expect(waitForElementsMock).toHaveBeenCalledExactlyOnceWith(page, JOB_ELEMENT_SELECTOR)
    })

    it('should locate the main summary element', async () => {
      setupSummaryPages([1])

      await provider.initializeSummary()

      expect(getElementMock).toHaveBeenCalledWith(page, SUMMARY_ELEMENT_SELECTOR)
    })

    it('should locate pagination buttons', async () => {
      setupSummaryPages([1])

      await provider.initializeSummary()

      expect(getElementMock).toHaveBeenCalledWith(page, PAGINATION_SELECTOR)
    })

    it('should use one page when pagination is missing', async () => {
      setupSummaryPages([2], [])

      await provider.initializeSummary()

      const result = await provider.getJobs()

      expect(result).toHaveLength(2)
      expect(page.goto).toHaveBeenCalledTimes(1)
    })

    it('should not read pagination labels when buttons are missing', async () => {
      const { pagination } = setupSummaryPages([1], [])

      await provider.initializeSummary()

      expect(pagination.allTextContentsMock).not.toHaveBeenCalled()
    })

    it('should support English pagination numbers', async () => {
      setupSummaryPages([1, 1, 1], ['1', '2', '3'])

      await provider.initializeSummary()

      const result = await provider.getJobs()

      expect(result).toHaveLength(3)
      expect(page.goto).toHaveBeenCalledTimes(3)
    })

    it('should support Persian pagination numbers', async () => {
      setupSummaryPages([1, 1, 1], ['۱', '۲', '۳'])

      await provider.initializeSummary()

      const result = await provider.getJobs()

      expect(result).toHaveLength(3)
      expect(page.goto).toHaveBeenCalledTimes(3)
    })

    it('should use the largest pagination number', async () => {
      setupSummaryPages([1, 1, 1], ['3', '1', '2'])

      await provider.initializeSummary()

      const result = await provider.getJobs()

      expect(result).toHaveLength(3)
    })

    it('should ignore non-numeric pagination labels', async () => {
      setupSummaryPages([1, 1], ['Previous', '۱', '...', '۲', 'Next'])

      await provider.initializeSummary()

      const result = await provider.getJobs()

      expect(result).toHaveLength(2)
    })

    it('should ignore zero pagination numbers', async () => {
      setupSummaryPages([1, 1], ['0', '1', '2'])

      await provider.initializeSummary()

      const result = await provider.getJobs()

      expect(result).toHaveLength(2)
    })

    it('should fall back to one page when pagination is invalid', async () => {
      const labels = ['Previous', '...', 'Next']

      setupSummaryPages([1], labels)

      await provider.initializeSummary()

      const result = await provider.getJobs()

      expect(result).toHaveLength(1)

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        `IranTalent Provider: Couldn't read the pagination: `,
        { labels },
      )
    })

    it('should propagate navigation errors', async () => {
      const error = new Error('Navigation failed')

      page.goto.mockRejectedValueOnce(error)

      await expect(provider.initializeSummary()).rejects.toBe(error)
    })

    it('should propagate waitForElements errors', async () => {
      const error = new Error('Job elements not found')

      waitForElementsMock.mockRejectedValueOnce(error)

      await expect(provider.initializeSummary()).rejects.toBe(error)
    })

    it('should propagate summary locator errors', async () => {
      const error = new Error('Summary not found')

      getElementMock.mockImplementationOnce(() => {
        throw error
      })

      await expect(provider.initializeSummary()).rejects.toBe(error)
    })

    it('should propagate pagination count errors', async () => {
      const { pagination } = setupSummaryPages([1])

      const error = new Error('Pagination count failed')

      pagination.countMock.mockRejectedValueOnce(error)

      await expect(provider.initializeSummary()).rejects.toBe(error)
    })

    it('should propagate pagination text errors', async () => {
      const { pagination } = setupSummaryPages([1])

      const error = new Error('Pagination text failed')

      pagination.allTextContentsMock.mockRejectedValueOnce(error)

      await expect(provider.initializeSummary()).rejects.toBe(error)
    })
  })

  // ------------------------------------------------
  // FULL mode
  // ------------------------------------------------

  describe('getJobs - FULL mode', () => {
    it('should return jobs from a single page', async () => {
      setupSummaryPages([3])

      await provider.initializeSummary()

      const result = await provider.getJobs()

      expect(result).toHaveLength(3)

      expect(parser.parseSummary).toHaveBeenCalledTimes(3)
    })

    it('should return jobs from all pages', async () => {
      setupSummaryPages([2, 3, 1])

      await provider.initializeSummary()

      const result = await provider.getJobs()

      expect(result).toHaveLength(6)

      expect(parser.parseSummary).toHaveBeenCalledTimes(6)
    })

    it('should preserve the order of parsed jobs', async () => {
      setupSummaryPages([2, 1])

      const jobs = [
        createCrawledJob({ title: 'First' }),
        createCrawledJob({ title: 'Second' }),
        createCrawledJob({ title: 'Third' }),
      ]

      parser.parseSummary
        .mockResolvedValueOnce(jobs[0])
        .mockResolvedValueOnce(jobs[1])
        .mockResolvedValueOnce(jobs[2])

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual(jobs)
    })

    it('should navigate to the correct page URLs', async () => {
      setupSummaryPages([1, 1, 1])

      await provider.initializeSummary()
      await provider.getJobs()

      expect(page.goto).toHaveBeenNthCalledWith(1, IRAN_TALENT_URL, { waitUntil: WAIT_UNTIL })

      expect(page.goto).toHaveBeenNthCalledWith(2, `${IRAN_TALENT_URL}&page=2`, {
        waitUntil: WAIT_UNTIL,
      })

      expect(page.goto).toHaveBeenNthCalledWith(3, `${IRAN_TALENT_URL}&page=3`, {
        waitUntil: WAIT_UNTIL,
      })
    })

    it('should wait for job elements on every page', async () => {
      setupSummaryPages([1, 1, 1])

      await provider.initializeSummary()
      await provider.getJobs()

      expect(waitForElementsMock).toHaveBeenCalledTimes(3)
    })

    it('should delay between pages', async () => {
      setupSummaryPages([1, 1, 1])

      await provider.initializeSummary()
      await provider.getJobs()

      expect(randomDelayMock).toHaveBeenCalledTimes(2)

      expect(randomDelayMock).toHaveBeenCalledWith(1_000, 3_000)
    })

    it('should not delay after the final page', async () => {
      setupSummaryPages([1])

      await provider.initializeSummary()
      await provider.getJobs()

      expect(randomDelayMock).not.toHaveBeenCalled()
    })

    it('should not retrieve the latest stored job', async () => {
      setupSummaryPages([1])

      await provider.initializeSummary()
      await provider.getJobs()

      expect(service.getLatestJobByProvider).not.toHaveBeenCalled()
    })

    it('should not filter jobs by publication date', async () => {
      setupSummaryPages([2])

      await provider.initializeSummary()
      await provider.getJobs()

      expect(isRecentMock).not.toHaveBeenCalled()
    })

    it('should skip jobs that cannot be parsed', async () => {
      setupSummaryPages([3])

      parser.parseSummary
        .mockResolvedValueOnce(createCrawledJob({ title: 'First' }))
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(createCrawledJob({ title: 'Third' }))

      await provider.initializeSummary()

      const result = await provider.getJobs()

      expect(result.map((job) => job.title)).toEqual(['First', 'Third'])

      expect(consoleErrorSpy).toHaveBeenCalledWith(`Couldn't parse a job: `, {
        page: 1,
        index: 2,
      })
    })

    it('should return an empty array when all jobs fail parsing', async () => {
      setupSummaryPages([3])

      parser.parseSummary.mockResolvedValue(undefined)

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual([])

      expect(consoleErrorSpy).toHaveBeenCalledTimes(3)
    })

    it('should return an empty array when no jobs exist', async () => {
      setupSummaryPages([0])

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual([])

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
    })

    it('should return an empty array before initialization', async () => {
      expect(await provider.getJobs()).toEqual([])

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
    })

    it('should preserve previously fetched jobs when navigation fails', async () => {
      setupSummaryPages([2, 2])

      await provider.initializeSummary()

      page.goto.mockRejectedValueOnce(new Error('Next page failed'))

      const result = await provider.getJobs()

      expect(result).toHaveLength(2)
    })

    it('should preserve previously fetched jobs when delay fails', async () => {
      setupSummaryPages([2, 2])

      await provider.initializeSummary()

      randomDelayMock.mockRejectedValueOnce(new Error('Delay failed'))

      const result = await provider.getJobs()

      expect(result).toHaveLength(2)
      expect(page.goto).toHaveBeenCalledTimes(1)
    })

    it('should stop crawling when parseSummary rejects', async () => {
      setupSummaryPages([2, 2])

      parser.parseSummary.mockRejectedValueOnce(new Error('Parser failed'))

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual([])

      expect(page.goto).toHaveBeenCalledTimes(1)
    })

    it('should log page fetching information', async () => {
      setupSummaryPages([1])

      await provider.initializeSummary()
      await provider.getJobs()

      expect(consoleInfoSpy).toHaveBeenCalledWith('IranTalent Provider: Fetching page "1"')
    })
  })

  // ------------------------------------------------
  // INCREMENTAL mode
  // ------------------------------------------------

  describe('getJobs - INCREMENTAL mode', () => {
    beforeEach(() => {
      provider = createProvider(ECrawlMode.INCREMENTAL)
    })

    it('should retrieve the latest IranTalent job', async () => {
      setupSummaryPages([1])

      await provider.initializeSummary()
      await provider.getJobs()

      expect(service.getLatestJobByProvider).toHaveBeenCalledExactlyOnceWith(EProvider.IRAN_TALENT)
    })

    it('should return all jobs when no previous job exists and dates are recent', async () => {
      setupSummaryPages([2, 2])

      service.getLatestJobByProvider.mockResolvedValue(null)

      isRecentMock.mockReturnValue(true)

      await provider.initializeSummary()

      expect(await provider.getJobs()).toHaveLength(4)
    })

    it('should compare dates using Tehran timezone', async () => {
      setupSummaryPages([1])

      service.getLatestJobByProvider.mockResolvedValue(
        createJob({
          postedAt: OLD_POSTED_AT,
        }),
      )

      await provider.initializeSummary()
      await provider.getJobs()

      expect(isRecentMock).toHaveBeenCalledWith(POSTED_AT, OLD_POSTED_AT, TEHRAN_TIMEZONE)
    })

    it('should pass undefined when the latest job has no date', async () => {
      setupSummaryPages([1])

      service.getLatestJobByProvider.mockResolvedValue(
        createJob({
          postedAt: undefined,
        }),
      )

      await provider.initializeSummary()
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

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual([recentJob])
    })

    it('should exclude old jobs', async () => {
      setupSummaryPages([2])

      isRecentMock.mockReturnValue(false)

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual([])
    })

    it('should include jobs without publication dates', async () => {
      setupSummaryPages([1])

      const job = createCrawledJob({
        postedAt: undefined,
      })

      parser.parseSummary.mockResolvedValue(job)

      isRecentMock.mockReturnValue(false)

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual([job])

      expect(isRecentMock).not.toHaveBeenCalled()
    })

    it('should continue crawling when the last job is recent', async () => {
      setupSummaryPages([1, 1, 1])

      isRecentMock.mockReturnValue(true)

      await provider.initializeSummary()

      expect(await provider.getJobs()).toHaveLength(3)

      expect(parser.parseSummary).toHaveBeenCalledTimes(3)
    })

    it('should stop parsing subsequent pages when the last job is old', async () => {
      setupSummaryPages([2, 2, 2])

      isRecentMock.mockReturnValue(false)

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual([])

      expect(parser.parseSummary).toHaveBeenCalledTimes(2)
    })

    it('should currently navigate once more after detecting an old last job', async () => {
      setupSummaryPages([1, 1, 1])

      isRecentMock.mockReturnValue(false)

      await provider.initializeSummary()
      await provider.getJobs()

      expect(page.goto).toHaveBeenCalledTimes(2)

      expect(page.goto).toHaveBeenLastCalledWith(`${IRAN_TALENT_URL}&page=2`, {
        waitUntil: WAIT_UNTIL,
      })
    })

    it('should continue when the last job has no date', async () => {
      setupSummaryPages([1, 1])

      parser.parseSummary.mockResolvedValue(
        createCrawledJob({
          postedAt: undefined,
        }),
      )

      await provider.initializeSummary()

      expect(await provider.getJobs()).toHaveLength(2)
    })

    it('should stop when all jobs on the current page fail parsing', async () => {
      setupSummaryPages([2, 2])

      parser.parseSummary.mockResolvedValue(undefined)

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual([])

      expect(parser.parseSummary).toHaveBeenCalledTimes(2)
    })

    it('should currently delay even on the final page', async () => {
      setupSummaryPages([1])

      await provider.initializeSummary()
      await provider.getJobs()

      expect(randomDelayMock).toHaveBeenCalledTimes(1)
    })

    it('should return an empty array when the current page is empty', async () => {
      setupSummaryPages([0])

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual([])
    })

    it('should preserve recent jobs when navigation fails', async () => {
      setupSummaryPages([2, 2])

      await provider.initializeSummary()

      page.goto.mockRejectedValueOnce(new Error('Navigation failed'))

      expect(await provider.getJobs()).toHaveLength(2)
    })

    it('should handle date comparison errors', async () => {
      setupSummaryPages([1])

      isRecentMock.mockImplementationOnce(() => {
        throw new Error('Date comparison failed')
      })

      await provider.initializeSummary()

      expect(await provider.getJobs()).toEqual([])

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
    })

    it('should propagate errors from the latest job service', async () => {
      const error = new Error('Database failed')

      service.getLatestJobByProvider.mockRejectedValueOnce(error)

      await provider.initializeSummary().catch(() => {})

      await expect(provider.getJobs()).rejects.toBe(error)
    })
  })

  // ------------------------------------------------
  // getJobsByCount
  // ------------------------------------------------

  describe('getJobsByCount', () => {
    it.each([1, 2, 3, 5])('should return %i jobs', async (count) => {
      setupSummaryPages([10])

      await provider.initializeSummary()

      const result = await provider.getJobsByCount(count)

      expect(result).toHaveLength(count)

      expect(parser.parseSummary).toHaveBeenCalledTimes(count)
    })

    it('should not navigate to another page', async () => {
      setupSummaryPages([5, 5])

      await provider.initializeSummary()
      await provider.getJobsByCount(3)

      expect(page.goto).toHaveBeenCalledTimes(1)
    })

    it('should not delay between jobs', async () => {
      setupSummaryPages([5])

      await provider.initializeSummary()
      await provider.getJobsByCount(3)

      expect(randomDelayMock).not.toHaveBeenCalled()
    })

    it('should not count all job elements when count is provided', async () => {
      const { summaries } = setupSummaryPages([5])

      await provider.initializeSummary()
      await provider.getJobsByCount(3)

      expect(summaries[0]?.jobElements.countMock).not.toHaveBeenCalled()
    })

    it('should pass the correct card locators to the parser', async () => {
      const { summaries } = setupSummaryPages([3])

      await provider.initializeSummary()
      await provider.getJobsByCount(3)

      summaries[0]?.cards.forEach((card, index) => {
        expect(parser.parseSummary).toHaveBeenNthCalledWith(index + 1, card)
      })
    })

    it('should skip unparseable jobs', async () => {
      setupSummaryPages([3])

      parser.parseSummary
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(createCrawledJob())
        .mockResolvedValueOnce(undefined)

      await provider.initializeSummary()

      expect(await provider.getJobsByCount(3)).toHaveLength(1)
    })

    it('should return an empty array when every job is unparseable', async () => {
      setupSummaryPages([3])

      parser.parseSummary.mockResolvedValue(undefined)

      await provider.initializeSummary()

      expect(await provider.getJobsByCount(3)).toEqual([])
    })

    it('should reject when count is zero', async () => {
      setupSummaryPages([3])

      await provider.initializeSummary()

      await expect(provider.getJobsByCount(0)).rejects.toThrow('No job elements found.')
    })

    it('should currently return an empty array for a negative count', async () => {
      setupSummaryPages([3])

      await provider.initializeSummary()

      expect(await provider.getJobsByCount(-1)).toEqual([])
    })

    it('should reject when the provider is not initialized', async () => {
      await expect(provider.getJobsByCount(3)).rejects.toThrow('mainSummaryElement is required')
    })

    it('should propagate parser errors', async () => {
      setupSummaryPages([3])

      const error = new Error('Parser failed')

      parser.parseSummary.mockRejectedValueOnce(error)

      await provider.initializeSummary()

      await expect(provider.getJobsByCount(3)).rejects.toBe(error)
    })
  })

  // ------------------------------------------------
  // getJobsWithoutDetail
  // ------------------------------------------------

  describe('getJobsWithoutDetail', () => {
    describe('service interaction', () => {
      it('should retrieve IranTalent jobs without details', async () => {
        await provider.getJobsWithoutDetail()

        expect(service.getJobsWithoutDetail).toHaveBeenCalledExactlyOnceWith(
          EProvider.IRAN_TALENT,
          undefined,
        )
      })

      it('should forward the requested count to the service', async () => {
        await provider.getJobsWithoutDetail(5)

        expect(service.getJobsWithoutDetail).toHaveBeenCalledExactlyOnceWith(
          EProvider.IRAN_TALENT,
          5,
        )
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
        const result = await provider.getJobsWithoutDetail()

        expect(result).toEqual([])

        expect(page.goto).not.toHaveBeenCalled()

        expect(extractJobDetailMock).not.toHaveBeenCalled()

        expect(service.saveJobDetail).not.toHaveBeenCalled()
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

        expect(page.goto).toHaveBeenCalledExactlyOnceWith(`${JOB_URL}/1`, { waitUntil: WAIT_UNTIL })
      })

      it('should locate the job detail element', async () => {
        setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(page.locator).toHaveBeenCalledExactlyOnceWith(DETAIL_ELEMENT_SELECTOR)
      })

      it('should select the first matching detail element', async () => {
        const detail = setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(detail.firstMock).toHaveBeenCalledTimes(1)
      })

      it('should wait for the detail element to be attached', async () => {
        const detail = setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(detail.waitForMock).toHaveBeenCalledExactlyOnceWith({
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

        expect(extractJobDetailMock).toHaveBeenCalledExactlyOnceWith(
          'Looking for a React developer',
        )
      })

      it('should pass the detail element and stored job URL to the parser', async () => {
        const detail = setupDetailElement()

        await provider.getJobsWithoutDetail()

        expect(parser.parseDetail).toHaveBeenCalledExactlyOnceWith(detail.element, `${JOB_URL}/1`)
      })

      it('should use the stored job URL instead of the redirected page URL', async () => {
        setupDetailElement()

        page.url.mockReturnValue('https://example.com/redirected')

        await provider.getJobsWithoutDetail()

        expect(parser.parseDetail).toHaveBeenCalledWith(expect.anything(), `${JOB_URL}/1`)
      })
    })

    // ----------------------------------------------
    // Merging extracted details
    // ----------------------------------------------

    describe('job detail merging', () => {
      beforeEach(() => {
        service.getJobsWithoutDetail.mockResolvedValue(createJobs(1))

        setupDetailElement()
      })

      it('should merge parsed details with extracted AI data', async () => {
        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledExactlyOnceWith('job-1', {
          applicationUrl: JOB_URL,
          salary: {
            raw: '30 - 45 Million Tomans',
          },
          description: 'Frontend developer job description',
          category: undefined,
          gender: undefined,
          experience: undefined,
          education: undefined,
          skills: ['React', 'TypeScript'],
          responsibilities: ['Develop user interfaces'],
          requirements: ['3 years of experience'],
          preferredQualifications: ['Next.js'],
          benefits: ['Health insurance'],
          workMode: EWorkMode.REMOTE,
          visaSponsorship: undefined,
        })
      })

      it('should preserve the salary extracted by the parser', async () => {
        const salary = {
          raw: '50 Million Tomans',
        }

        parser.parseDetail.mockResolvedValue(createCrawledJobDetail({ salary }))

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({ salary }),
        )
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

      it('should use the category extracted by AI', async () => {
        extractJobDetailMock.mockResolvedValue(
          createExtractedJob({
            category: 'Software Engineering',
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

      it('should use the experience extracted by AI', async () => {
        const experience = {
          raw: '3 years of experience',
          minYears: 3,
          maxYears: 3,
        }

        extractJobDetailMock.mockResolvedValue(createExtractedJob({ experience }))

        await provider.getJobsWithoutDetail()

        expect(service.saveJobDetail).toHaveBeenCalledWith(
          'job-1',
          expect.objectContaining({ experience }),
        )
      })

      it('should override parsed skills with AI skills', async () => {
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

      it('should convert an empty description to undefined', async () => {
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
        const detail = createCrawledJobDetail()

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

      expect(service.getJobsWithoutDetail).toHaveBeenCalledExactlyOnceWith(
        EProvider.IRAN_TALENT,
        count,
      )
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
