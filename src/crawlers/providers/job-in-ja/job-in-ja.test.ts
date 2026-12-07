import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Page } from 'playwright'

import { EContractType, EJobStatus, EProvider, type ICrawledJob, type IJob } from '../../../types'
import type { IJobService } from '../../../services'
import { ECrawlJobMode, ECrawlMode, TEHRAN_TIMEZONE } from '../../../constants'
import type { JobParser } from '../../parsers'
import { WAIT_UNTIL } from '../../constants'
import {
  DETAIL_ELEMENT_SELECTOR,
  JOB_IN_JA_URL,
  SUMMARY_ELEMENT_SELECTOR,
} from './job-in-ja.constant'
import { JobInJaCreator } from './job-in-ja.creator'
import { JobInJaProduct } from './job-in-ja.product'

const mocks = vi.hoisted(() => ({
  getElement: vi.fn(),
  isRecent: vi.fn(),
  randomDelay: vi.fn(),
  extractJobDetail: vi.fn(),
  parseSummary: vi.fn(),
  parseDetail: vi.fn(),
}))

vi.mock('../../../utilities', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utilities')>()),
  getElement: mocks.getElement,
  isRecent: mocks.isRecent,
  randomDelay: mocks.randomDelay,
}))

vi.mock('../../parsers', () => ({
  JobInJaParser: class {},
  JobParser: class {
    parseSummary = mocks.parseSummary
    parseDetail = mocks.parseDetail
  },
}))

vi.mock('../../../api', () => ({
  JobExtractionApi: class {},
}))

vi.mock('../../../services', () => ({
  JobExtractionService: class {
    extractJobDetail = mocks.extractJobDetail
  },
}))

const crawledJob: ICrawledJob = {
  title: 'Frontend Developer',
  url: 'https://jobinja.ir/jobs/123',
  provider: EProvider.JOB_IN_JA,
  contractType: EContractType.FULL_TIME,
  postedAt: new Date('2026-12-01'),
  company: { fullName: 'Example Company' },
  location: { country: 'Iran', province: 'Tehran' },
}

const job: IJob = {
  ...crawledJob,
  id: 'job-1',
  status: EJobStatus.ACTIVE,
  createdAt: new Date(),
  updatedAt: new Date(),
  detail: undefined,
}

class TestableCreator extends JobInJaCreator {
  public createProvider(page: Page) {
    return super.createProvider(page)
  }
}

describe('JobInJa Provider', () => {
  const page = {
    goto: vi.fn(),
    locator: vi.fn(),
    url: vi.fn(),
  }

  const parser = {
    parseSummary: mocks.parseSummary,
    parseDetail: mocks.parseDetail,
  }

  const service = {
    getLatestJobByProvider: vi.fn(),
    getJobsWithoutDetail: vi.fn(),
    saveJobDetail: vi.fn(),
  }

  const jobElements = {
    count: vi.fn(),
    nth: vi.fn(),
  }

  const summaryElement = {
    locator: vi.fn(),
  }

  const paginationElement = {
    count: vi.fn(),
    nth: vi.fn(),
    locator: vi.fn(),
    textContent: vi.fn(),
  }

  const detailElement = {
    count: vi.fn(),
    waitFor: vi.fn(),
    innerText: vi.fn(),
  }

  const mockPage = page as unknown as Page
  const mockService = service as unknown as IJobService

  const createProduct = (mode = ECrawlMode.FULL) =>
    new JobInJaProduct(mockPage, parser as unknown as JobParser, mockService, mode)

  beforeEach(() => {
    vi.resetAllMocks()

    jobElements.count.mockResolvedValue(2)
    jobElements.nth.mockReturnValue({})
    summaryElement.locator.mockReturnValue(jobElements)

    paginationElement.count.mockResolvedValue(3)
    paginationElement.nth.mockReturnValue(paginationElement)
    paginationElement.locator.mockReturnValue(paginationElement)
    paginationElement.textContent.mockResolvedValue('۱')

    mocks.getElement.mockImplementation((_page: Page, selector: string) => {
      if (selector === SUMMARY_ELEMENT_SELECTOR) {
        return summaryElement
      }

      if (selector === '#js-jobSearchPaginator ul > li') {
        return paginationElement
      }

      throw new Error(`Unexpected selector: ${selector}`)
    })

    mocks.parseSummary.mockResolvedValue(crawledJob)
    mocks.parseDetail.mockResolvedValue({
      applicationUrl: job.url,
      salary: { raw: '30000000' },
    })

    mocks.isRecent.mockReturnValue(true)

    service.getLatestJobByProvider.mockResolvedValue(job)
    service.getJobsWithoutDetail.mockResolvedValue([job])
    service.saveJobDetail.mockResolvedValue(job)

    page.url.mockReturnValue(job.url)
    page.locator.mockReturnValue(detailElement)

    detailElement.count.mockResolvedValue(1)
    detailElement.innerText.mockResolvedValue('Job description')

    mocks.extractJobDetail.mockResolvedValue({
      description: 'Extracted description',
      skills: ['React'],
    })
  })

  describe('JobInJaCreator', () => {
    it('should create and initialize the default provider', async () => {
      const creator = new TestableCreator(mockService)
      const product = await creator.createProvider(mockPage)

      expect(product).toBeInstanceOf(JobInJaProduct)
      expect(page.goto).toHaveBeenCalledWith(JOB_IN_JA_URL, {
        waitUntil: WAIT_UNTIL,
      })

      await product.getJobs()

      expect(service.getLatestJobByProvider).toHaveBeenCalledWith(EProvider.JOB_IN_JA)
    })

    it('should skip initialization in detail mode', async () => {
      const creator = new TestableCreator(mockService, ECrawlJobMode.DETAIL, ECrawlMode.FULL)

      const product = await creator.createProvider(mockPage)

      expect(product).toBeInstanceOf(JobInJaProduct)
      expect(page.goto).not.toHaveBeenCalled()
    })

    it('should propagate initialization errors', async () => {
      page.goto.mockRejectedValueOnce(new Error('Initialization failed'))

      const creator = new TestableCreator(mockService)

      await expect(creator.createProvider(mockPage)).rejects.toThrow('Initialization failed')
    })
  })

  describe('JobInJaProduct', () => {
    it('should initialize the summary page', async () => {
      await createProduct().initializeSummary()

      expect(page.goto).toHaveBeenCalledWith(JOB_IN_JA_URL, {
        waitUntil: WAIT_UNTIL,
      })

      expect(mocks.getElement).toHaveBeenCalledWith(mockPage, SUMMARY_ELEMENT_SELECTOR)
    })

    it('should fetch all pages in full mode', async () => {
      paginationElement.textContent.mockResolvedValue('۳')

      const product = createProduct()
      await product.initializeSummary()

      expect(await product.getJobs()).toHaveLength(6)
      expect(mocks.parseSummary).toHaveBeenCalledTimes(6)

      expect(page.goto).toHaveBeenCalledWith(`${JOB_IN_JA_URL}&page=2`, { waitUntil: WAIT_UNTIL })

      expect(page.goto).toHaveBeenCalledWith(`${JOB_IN_JA_URL}&page=3`, { waitUntil: WAIT_UNTIL })

      expect(service.getLatestJobByProvider).not.toHaveBeenCalled()
    })

    it('should use one page when pagination is missing', async () => {
      paginationElement.count.mockResolvedValue(0)

      const product = createProduct()
      await product.initializeSummary()

      expect(await product.getJobs()).toHaveLength(2)
      expect(page.goto).toHaveBeenCalledOnce()
    })

    it('should return only recent jobs in incremental mode', async () => {
      const oldJob = {
        ...crawledJob,
        postedAt: new Date('2026-01-01'),
      }

      mocks.parseSummary.mockResolvedValueOnce(crawledJob).mockResolvedValueOnce(oldJob)

      mocks.isRecent.mockImplementation((date: Date) => date === crawledJob.postedAt)

      const product = createProduct(ECrawlMode.INCREMENTAL)
      await product.initializeSummary()

      expect(await product.getJobs()).toEqual([crawledJob])

      expect(service.getLatestJobByProvider).toHaveBeenCalledWith(EProvider.JOB_IN_JA)

      expect(mocks.isRecent).toHaveBeenCalledWith(oldJob.postedAt, job.postedAt, TEHRAN_TIMEZONE)
    })

    it('should fetch the requested number of jobs', async () => {
      const product = createProduct()
      await product.initializeSummary()

      expect(await product.getJobsByCount(1)).toEqual([crawledJob])
      expect(mocks.parseSummary).toHaveBeenCalledOnce()
    })

    it('should skip jobs that cannot be parsed', async () => {
      mocks.parseSummary.mockResolvedValueOnce(undefined)

      const product = createProduct()
      await product.initializeSummary()

      expect(await product.getJobsByCount(2)).toEqual([crawledJob])
    })

    it('should extract and save job details', async () => {
      const finalUrl = `${job.url}/redirected`

      page.url.mockReturnValue(finalUrl)

      mocks.parseDetail.mockResolvedValue({
        applicationUrl: finalUrl,
        salary: { raw: '30000000' },
      })

      const result = await createProduct().getJobsWithoutDetailByCount(1)

      expect(result).toEqual([job])

      expect(service.getJobsWithoutDetail).toHaveBeenCalledWith(EProvider.JOB_IN_JA, 1)

      expect(page.locator).toHaveBeenCalledWith(DETAIL_ELEMENT_SELECTOR)

      expect(mocks.extractJobDetail).toHaveBeenCalledWith('Job description')

      expect(mocks.parseDetail).toHaveBeenCalledWith(detailElement, finalUrl)

      expect(service.saveJobDetail).toHaveBeenCalledWith(
        job.id,
        expect.objectContaining({
          applicationUrl: finalUrl,
          description: 'Extracted description',
          skills: ['React'],
          salary: { raw: '30000000' },
        }),
      )
    })

    it('should continue when job extraction fails', async () => {
      const secondJob = { ...job, id: 'job-2' }

      service.getJobsWithoutDetail.mockResolvedValue([job, secondJob])

      mocks.extractJobDetail.mockRejectedValueOnce(new Error('Extraction failed'))

      await createProduct().getJobsWithoutDetail()

      expect(service.saveJobDetail).toHaveBeenCalledOnce()

      expect(service.saveJobDetail).toHaveBeenCalledWith(secondJob.id, expect.any(Object))
    })
  })
})
