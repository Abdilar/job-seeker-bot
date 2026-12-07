import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Page } from 'playwright'

import { EContractType, EJobStatus, EProvider, type ICrawledJob, type IJob } from '../../../types'
import type { IJobService } from '../../../services'
import { ECrawlJobMode, ECrawlMode, TEHRAN_TIMEZONE } from '../../../constants'
import type { JobParser } from '../../parsers'
import { WAIT_UNTIL } from '../../constants'
import {
  DETAIL_ELEMENT_SELECTOR,
  IRAN_TALENT_URL,
  JOB_ELEMENT_SELECTOR,
  SUMMARY_ELEMENT_SELECTOR,
} from './iran-talent.constant'
import { IranTalentCreator } from './iran-talent.creator'
import { IranTalentProduct } from './iran-talent.product'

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
  IranTalentParser: class {},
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
  url: 'https://www.irantalent.com/job/frontend-developer/123',
  provider: EProvider.IRAN_TALENT,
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

class TestableCreator extends IranTalentCreator {
  public createProvider(page: Page) {
    return super.createProvider(page)
  }
}

describe('IranTalent Provider', () => {
  const page = {
    goto: vi.fn(),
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

  const paginationElement = {
    count: vi.fn(),
    allTextContents: vi.fn(),
  }

  const detailElement = {
    first: vi.fn(),
    count: vi.fn(),
    waitFor: vi.fn(),
    innerText: vi.fn(),
  }

  const mockPage = page as unknown as Page
  const mockService = service as unknown as IJobService

  const createProduct = (mode = ECrawlMode.FULL) =>
    new IranTalentProduct(mockPage, parser as unknown as JobParser, mockService, mode)

  beforeEach(() => {
    vi.resetAllMocks()

    jobElements.count.mockResolvedValue(2)
    jobElements.nth.mockReturnValue({})

    summaryElement.locator.mockReturnValue(jobElements)

    paginationElement.count.mockResolvedValue(1)
    paginationElement.allTextContents.mockResolvedValue(['۱'])

    mocks.getElement.mockImplementation((_page: Page, selector: string) => {
      if (selector === SUMMARY_ELEMENT_SELECTOR) {
        return summaryElement
      }

      if (selector === 'button.page-number') {
        return paginationElement
      }

      throw new Error(`Unexpected selector: ${selector}`)
    })

    mocks.parseSummary.mockResolvedValue(crawledJob)

    mocks.parseDetail.mockResolvedValue({
      applicationUrl: job.url,
      salary: { raw: 'Negotiable' },
    })

    mocks.isRecent.mockReturnValue(true)

    service.getLatestJobByProvider.mockResolvedValue(job)
    service.getJobsWithoutDetail.mockResolvedValue([job])
    service.saveJobDetail.mockResolvedValue(job)

    page.locator.mockReturnValue(detailElement)

    detailElement.first.mockReturnValue(detailElement)
    detailElement.count.mockResolvedValue(1)
    detailElement.innerText.mockResolvedValue('Job description')

    mocks.extractJobDetail.mockResolvedValue({
      description: 'Extracted description',
      skills: ['React'],
    })
  })

  describe('IranTalentCreator', () => {
    it('should create and initialize the default provider', async () => {
      const creator = new TestableCreator(mockService)
      const product = await creator.createProvider(mockPage)

      expect(product).toBeInstanceOf(IranTalentProduct)

      expect(page.goto).toHaveBeenCalledWith(IRAN_TALENT_URL, { waitUntil: WAIT_UNTIL })

      await product.getJobs()

      expect(service.getLatestJobByProvider).toHaveBeenCalledWith(EProvider.IRAN_TALENT)
    })

    it('should skip summary initialization in detail mode', async () => {
      const creator = new TestableCreator(mockService, ECrawlJobMode.DETAIL, ECrawlMode.FULL)

      const product = await creator.createProvider(mockPage)

      expect(product).toBeInstanceOf(IranTalentProduct)
      expect(page.goto).not.toHaveBeenCalled()
      expect(mocks.waitForElements).not.toHaveBeenCalled()
    })

    it('should propagate initialization errors', async () => {
      page.goto.mockRejectedValueOnce(new Error('Initialization failed'))

      const creator = new TestableCreator(mockService)

      await expect(creator.createProvider(mockPage)).rejects.toThrow('Initialization failed')
    })
  })

  describe('IranTalentProduct', () => {
    it('should initialize the summary page', async () => {
      await createProduct().initializeSummary()

      expect(page.goto).toHaveBeenCalledWith(IRAN_TALENT_URL, { waitUntil: WAIT_UNTIL })

      expect(mocks.waitForElements).toHaveBeenCalledWith(mockPage, JOB_ELEMENT_SELECTOR)

      expect(mocks.getElement).toHaveBeenCalledWith(mockPage, SUMMARY_ELEMENT_SELECTOR)
    })

    it('should fetch all pages in full mode', async () => {
      paginationElement.count.mockResolvedValue(3)

      paginationElement.allTextContents.mockResolvedValue(['۱', '۲', '۳'])

      const product = createProduct()

      await product.initializeSummary()

      expect(await product.getJobs()).toHaveLength(6)
      expect(mocks.parseSummary).toHaveBeenCalledTimes(6)

      expect(page.goto).toHaveBeenCalledWith(`${IRAN_TALENT_URL}&page=2`, { waitUntil: WAIT_UNTIL })

      expect(page.goto).toHaveBeenCalledWith(`${IRAN_TALENT_URL}&page=3`, { waitUntil: WAIT_UNTIL })

      expect(service.getLatestJobByProvider).not.toHaveBeenCalled()
    })

    it('should use a single page when pagination is missing', async () => {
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

      expect(service.getLatestJobByProvider).toHaveBeenCalledWith(EProvider.IRAN_TALENT)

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

    it('should extract and save details while preserving salary', async () => {
      const result = await createProduct().getJobsWithoutDetailByCount(1)

      expect(result).toEqual([job])

      expect(service.getJobsWithoutDetail).toHaveBeenCalledWith(EProvider.IRAN_TALENT, 1)

      expect(page.locator).toHaveBeenCalledWith(DETAIL_ELEMENT_SELECTOR)

      expect(detailElement.first).toHaveBeenCalledOnce()

      expect(mocks.extractJobDetail).toHaveBeenCalledWith('Job description')

      expect(service.saveJobDetail).toHaveBeenCalledWith(
        job.id,
        expect.objectContaining({
          applicationUrl: job.url,
          description: 'Extracted description',
          skills: ['React'],
          salary: { raw: 'Negotiable' },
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
