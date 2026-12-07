import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Locator, Page } from 'playwright'

import { EContractType, EJobStatus, EProvider, type ICrawledJob, type IJob } from '../../../types'
import type { IJobService } from '../../../services'
import { ECrawlJobMode, ECrawlMode, TEHRAN_TIMEZONE } from '../../../constants'
import type { JobParser } from '../../parsers'
import { WAIT_UNTIL } from '../../constants'
import {
  DETAIL_ELEMENT_SELECTOR,
  JOB_ELEMENT_SELECTOR,
  JOB_VISION_URL,
  SUMMARY_ELEMENT_SELECTOR,
} from './job-vision.constant'
import { JobVisionCreator } from './job-vision.creator'
import { JobVisionProduct } from './job-vision.product'

const mocks = vi.hoisted(() => ({
  getElement: vi.fn(),
  isRecent: vi.fn(),
  randomDelay: vi.fn(),
  waitForElements: vi.fn(),
  extractJobDetail: vi.fn(),
  parseSummary: vi.fn(),
  parseDetail: vi.fn(),
}))

vi.mock('../../../utilities', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utilities')>()),
  getElement: mocks.getElement,
  isRecent: mocks.isRecent,
  randomDelay: mocks.randomDelay,
  waitForElements: mocks.waitForElements,
}))

vi.mock('../../parsers', () => ({
  JobVisionParser: class {},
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
  url: 'https://jobvision.ir/jobs/123',
  provider: EProvider.JOB_VISION,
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

class TestableCreator extends JobVisionCreator {
  public createProvider(page: Page) {
    return super.createProvider(page)
  }
}

describe('JobVision Provider', () => {
  const page = {
    goto: vi.fn(),
    addInitScript: vi.fn(),
    locator: vi.fn(),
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

  const totalElement = {
    first: vi.fn(),
    count: vi.fn(),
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
    new JobVisionProduct(mockPage, parser as unknown as JobParser, mockService, mode)

  beforeEach(() => {
    vi.resetAllMocks()

    jobElements.count.mockResolvedValue(2)
    jobElements.nth.mockReturnValue({})

    summaryElement.locator.mockReturnValue(jobElements)

    totalElement.first.mockReturnValue(totalElement)
    totalElement.count.mockResolvedValue(1)
    totalElement.textContent.mockResolvedValue('۲ موقعیت شغلی')

    mocks.getElement.mockImplementation((_page: Page, selector: string) =>
      selector === SUMMARY_ELEMENT_SELECTOR ? summaryElement : totalElement,
    )

    mocks.parseSummary.mockResolvedValue(crawledJob)
    mocks.parseDetail.mockResolvedValue({
      applicationUrl: job.url,
    })

    mocks.isRecent.mockReturnValue(true)

    service.getLatestJobByProvider.mockResolvedValue(job)
    service.getJobsWithoutDetail.mockResolvedValue([job])
    service.saveJobDetail.mockResolvedValue(job)

    page.locator.mockReturnValue(detailElement)

    detailElement.count.mockResolvedValue(1)
    detailElement.innerText.mockResolvedValue('Job description')

    mocks.extractJobDetail.mockResolvedValue({
      description: 'Extracted description',
      skills: ['React'],
    })
  })

  describe('JobVisionCreator', () => {
    it('should create and initialize the default provider', async () => {
      const creator = new TestableCreator(mockService)
      const product = await creator.createProvider(mockPage)

      expect(product).toBeInstanceOf(JobVisionProduct)
      expect(page.goto).toHaveBeenCalledWith(JOB_VISION_URL, {
        waitUntil: WAIT_UNTIL,
      })

      await product.getJobs()

      expect(service.getLatestJobByProvider).toHaveBeenCalledWith(EProvider.JOB_VISION)
    })

    it('should skip summary initialization in detail mode', async () => {
      const creator = new TestableCreator(mockService, ECrawlJobMode.DETAIL, ECrawlMode.FULL)

      const product = await creator.createProvider(mockPage)

      expect(product).toBeInstanceOf(JobVisionProduct)
      expect(page.goto).not.toHaveBeenCalled()
      expect(page.addInitScript).not.toHaveBeenCalled()

      await product.initializeSummary()
      await product.getJobs()

      expect(service.getLatestJobByProvider).not.toHaveBeenCalled()
    })

    it('should propagate initialization errors', async () => {
      page.goto.mockRejectedValueOnce(new Error('Initialization failed'))

      const creator = new TestableCreator(mockService)

      await expect(creator.createProvider(mockPage)).rejects.toThrow('Initialization failed')
    })
  })

  describe('JobVisionProduct', () => {
    it('should initialize the summary page', async () => {
      await createProduct().initializeSummary()

      expect(page.addInitScript).toHaveBeenCalledWith('sessionStorage.clear()')

      expect(page.goto).toHaveBeenCalledWith(JOB_VISION_URL, {
        waitUntil: WAIT_UNTIL,
      })

      expect(mocks.waitForElements).toHaveBeenCalledWith(mockPage, 'job-card > a')
    })

    it('should fetch all pages in full mode', async () => {
      totalElement.textContent.mockResolvedValue('۴ موقعیت شغلی')

      const product = createProduct()

      await product.initializeSummary()

      expect(await product.getJobs()).toHaveLength(4)
      expect(mocks.parseSummary).toHaveBeenCalledTimes(4)

      expect(page.goto).toHaveBeenCalledWith(`${JOB_VISION_URL}&page=2`, { waitUntil: WAIT_UNTIL })

      expect(service.getLatestJobByProvider).not.toHaveBeenCalled()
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

      expect(service.getLatestJobByProvider).toHaveBeenCalledWith(EProvider.JOB_VISION)

      expect(mocks.isRecent).toHaveBeenCalledWith(oldJob.postedAt, job.postedAt, TEHRAN_TIMEZONE)
    })

    it('should fetch the requested number of jobs', async () => {
      const product = createProduct()

      await product.initializeSummary()

      expect(await product.getJobsByCount(1)).toEqual([crawledJob])

      expect(summaryElement.locator).toHaveBeenCalledWith(JOB_ELEMENT_SELECTOR)

      expect(mocks.parseSummary).toHaveBeenCalledOnce()
    })

    it('should skip jobs that cannot be parsed', async () => {
      mocks.parseSummary.mockResolvedValueOnce(undefined)

      const product = createProduct()

      await product.initializeSummary()

      expect(await product.getJobsByCount(2)).toEqual([crawledJob])
    })

    it('should extract and save job details', async () => {
      const result = await createProduct().getJobsWithoutDetailByCount(1)

      expect(result).toEqual([job])

      expect(service.getJobsWithoutDetail).toHaveBeenCalledWith(EProvider.JOB_VISION, 1)

      expect(page.locator).toHaveBeenCalledWith(DETAIL_ELEMENT_SELECTOR)

      expect(mocks.extractJobDetail).toHaveBeenCalledWith('Job description')

      expect(service.saveJobDetail).toHaveBeenCalledWith(
        job.id,
        expect.objectContaining({
          applicationUrl: job.url,
          description: 'Extracted description',
          skills: ['React'],
        }),
      )
    })

    it('should continue processing when job extraction fails', async () => {
      const secondJob = { ...job, id: 'job-2' }

      service.getJobsWithoutDetail.mockResolvedValue([job, secondJob])

      mocks.extractJobDetail.mockRejectedValueOnce(new Error('Extraction failed'))

      await createProduct().getJobsWithoutDetail()

      expect(service.saveJobDetail).toHaveBeenCalledTimes(1)

      expect(service.saveJobDetail).toHaveBeenCalledWith(secondJob.id, expect.any(Object))
    })
  })
})
