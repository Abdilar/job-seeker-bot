import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Locator, Page } from 'playwright'

import { EContractType, EEducationLevel, EGender, EProvider, EWorkMode } from '../../../types'
import { IRAN_LOCATION } from '../../constants'
import { JobInJaParser } from './jab-in-ja.parse'

const JOB_URL = 'https://jobinja.ir/jobs/123'
const CURRENT_DATE = new Date('2026-12-04T12:00:00.000Z')
const POSTED_AT = new Date('2026-12-01T12:00:00.000Z')

const createTextLocator = (text: string) => ({
  textContent: vi.fn().mockResolvedValue(text),
})

const createSummaryContent = (href: string | null = JOB_URL): Locator => {
  const attributes = [' شرکت نمونه | Example Company ', ' تهران، تهران ', ' قرارداد تمام وقت ']

  return {
    locator: vi.fn((selector: string) => {
      switch (selector) {
        case '.c-jobListView__titleLink':
          return {
            getAttribute: vi.fn().mockResolvedValue(href),
            textContent: vi.fn().mockResolvedValue(' Frontend Developer '),
          }

        case '.c-jobListView__passedDays':
          return createTextLocator('۳ روز پیش')

        case '.c-jobListView__metaItem':
          return {
            nth: vi.fn((index: number) => ({
              locator: vi.fn(() => ({
                ...createTextLocator(attributes[index]),
                nth: vi.fn(() => createTextLocator(attributes[index])),
              })),
            })),
          }

        default:
          throw new Error(`Unexpected selector: ${selector}`)
      }
    }),
  } as unknown as Locator
}

const createDetailContent = (items: Record<string, string[]> = {}): Locator => {
  const entries = Object.entries(items)

  return {
    locator: vi.fn(() => ({
      count: vi.fn().mockResolvedValue(entries.length),
      nth: vi.fn((index: number) => ({
        locator: vi.fn((selector: string) =>
          selector === '.c-infoBox__itemTitle'
            ? createTextLocator(entries[index][0])
            : {
                allTextContents: vi.fn().mockResolvedValue(entries[index][1]),
              },
        ),
      })),
    })),
  } as unknown as Locator
}

describe('JobInJaParser', () => {
  const parser = new JobInJaParser({} as Page)

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(CURRENT_DATE)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should parse job summary correctly', async () => {
    const result = await parser.parseSummary(createSummaryContent())

    expect(result).toMatchObject({
      title: 'Frontend Developer',
      url: JOB_URL,
      provider: EProvider.JOB_IN_JA,
      contractType: EContractType.FULL_TIME,
      company: {
        fullName: 'شرکت نمونه | Example Company',
        persianName: 'شرکت نمونه',
        englishName: 'Example Company',
      },
      location: {
        country: IRAN_LOCATION,
        province: 'تهران',
      },
    })

    expect(result?.postedAt).toBeInstanceOf(Date)
    expect(result?.postedAt?.toISOString().slice(0, 10)).toBe(POSTED_AT.toISOString().slice(0, 10))
  })

  it('should return undefined when the job URL is missing', async () => {
    await expect(parser.parseSummary(createSummaryContent(null))).resolves.toBeUndefined()
  })

  it('should parse job details correctly', async () => {
    const content = createDetailContent({
      'دسته بندی شغلی': ['برنامه نویسی'],
      حقوق: ['از ۳۰,۰۰۰,۰۰۰ تومان'],
      جنسیت: ['زن'],
      'حداقل مدرک تحصیلی': ['کارشناسی'],
      'مهارت های مورد نیاز': ['React', 'TypeScript', ''],
      'نوع همکاری': ['تمام وقت', 'دورکاری'],
      'حداقل سابقه کار': ['۳ سال'],
    })

    expect(await parser.parseDetail(content, JOB_URL)).toEqual({
      category: 'برنامه نویسی',
      salary: { raw: '30000000' },
      gender: EGender.WOMAN,
      education: EEducationLevel.BACHELOR,
      skills: ['React', 'TypeScript'],
      workMode: EWorkMode.HYBRID,
      experience: {
        raw: '۳ سال',
        minYears: 3,
      },
      applicationUrl: JOB_URL,
    })
  })

  it.each([
    ['۳ سال', { minYears: 3 }],
    ['کمتر از ۲ سال', { maxYears: 2 }],
    ['۲ تا ۵ سال', { minYears: 2, maxYears: 5 }],
    ['مهم نیست', undefined],
  ])('should parse experience: %s', async (raw, expected) => {
    const result = await parser.parseDetail(
      createDetailContent({
        'حداقل سابقه کار': [raw],
      }),
      JOB_URL,
    )

    expect(result?.experience).toEqual(expected ? { raw, ...expected } : undefined)
  })

  it.each([
    [['تمام وقت'], EWorkMode.ONSITE],
    [['پاره وقت'], EWorkMode.ONSITE],
    [['دورکاری'], EWorkMode.REMOTE],
    [['تمام وقت', 'دورکاری'], EWorkMode.HYBRID],
    [[], undefined],
  ])('should parse work mode: %j', async (values, expected) => {
    const result = await parser.parseDetail(
      createDetailContent({
        'نوع همکاری': values,
      }),
      JOB_URL,
    )

    expect(result?.workMode).toBe(expected)
  })

  it('should handle negotiable salary and unrestricted qualifications', async () => {
    const result = await parser.parseDetail(
      createDetailContent({
        حقوق: ['توافقی'],
        جنسیت: ['مهم نیست'],
        'حداقل مدرک تحصیلی': ['مهم نیست'],
      }),
      JOB_URL,
    )

    expect(result?.salary).toEqual({ raw: '' })
    expect(result?.gender).toBeUndefined()
    expect(result?.education).toBeUndefined()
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
