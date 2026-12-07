import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Locator } from 'playwright'

import { EContractType, EProvider } from '../../../types'
import { convertDaysAgoToJalaliDate } from '../../../utilities'
import { TODAY } from '../../../constants'
import { IRAN_LOCATION } from '../../constants'
import {
  COMPANY_SELECTOR,
  JOB_VISION_ORIGIN,
  LOCATION_SELECTOR,
  PART_TIME_SELECTOR,
  PASSED_DAYS_SELECTOR,
  TITLE_SELECTOR,
  YESTERDAY,
} from './job-vision.constant'
import { JobVisionParser } from './job-vision.parser'

vi.mock('../../../utilities', () => ({
  convertDaysAgoToJalaliDate: vi.fn(),
}))

const POSTED_AT = new Date('2026-12-01')
const JOB_URL = `${JOB_VISION_ORIGIN}/jobs/123456`

const createContent = ({
  href = '/jobs/123456',
  passedDays = '۳ روز پیش',
  partTime = false,
}: {
  href?: string | null
  passedDays?: string
  partTime?: boolean
} = {}): Locator => {
  const values: Record<string, string> = {
    [TITLE_SELECTOR]: ' Frontend Developer ',
    [COMPANY_SELECTOR]: ' Example Company ',
    [LOCATION_SELECTOR]: ' تهران ',
    [PASSED_DAYS_SELECTOR]: passedDays,
    '.yn_price': '۲۰ تا ۳۰ میلیون تومان',
  }

  return {
    getAttribute: vi.fn().mockResolvedValue(href),
    locator: vi.fn((selector: string) => {
      const locator = {
        count: vi.fn().mockResolvedValue(selector === PART_TIME_SELECTOR ? Number(partTime) : 1),
        textContent: vi.fn().mockResolvedValue(values[selector] ?? ''),
      }

      return {
        ...locator,
        first: vi.fn().mockReturnValue(locator),
      }
    }),
  } as unknown as Locator
}

describe('JobVisionParser', () => {
  const parser = new JobVisionParser()

  beforeEach(() => {
    vi.clearAllMocks()

    vi.mocked(convertDaysAgoToJalaliDate).mockReturnValue(POSTED_AT)
  })

  it('should parse a job summary correctly', async () => {
    const result = await parser.parseSummary(createContent())

    expect(result).toEqual({
      title: 'Frontend Developer',
      url: JOB_URL,
      provider: EProvider.JOB_VISION,
      postedAt: POSTED_AT,
      contractType: EContractType.FULL_TIME,
      company: { fullName: 'Example Company' },
      location: {
        country: IRAN_LOCATION,
        province: 'تهران',
      },
    })
  })

  it('should detect part-time jobs', async () => {
    const result = await parser.parseSummary(createContent({ partTime: true }))

    expect(result?.contractType).toBe(EContractType.PART_TIME)
  })

  it.each([
    ['۳ روز پیش', '3'],
    [YESTERDAY, '1'],
    ['امروز', TODAY],
  ])('should parse the passed days: %s', async (input, expected) => {
    await parser.parseSummary(createContent({ passedDays: input }))

    expect(convertDaysAgoToJalaliDate).toHaveBeenCalledWith(expected)
  })

  it('should normalize the job URL', async () => {
    const result = await parser.parseSummary(
      createContent({
        href: '/jobs/123456?source=search#detail',
      }),
    )

    expect(result?.url).toBe(JOB_URL)
  })

  it.each([null, '/invalid-url'])(
    'should return undefined for an invalid job URL: %s',
    async (href) => {
      const result = await parser.parseSummary(createContent({ href }))

      expect(result).toBeUndefined()
    },
  )

  it('should parse job details correctly', async () => {
    const result = await parser.parseDetail(createContent(), JOB_URL)

    expect(result).toEqual({
      salary: {
        raw: '۲۰ تا ۳۰ میلیون تومان',
      },
      applicationUrl: JOB_URL,
    })
  })

  it('should return undefined when detail parsing fails', async () => {
    const content = {
      locator: vi.fn(() => {
        throw new Error('Locator error')
      }),
    } as unknown as Locator

    await expect(parser.parseDetail(content, JOB_URL)).resolves.toBeUndefined()
  })
})
