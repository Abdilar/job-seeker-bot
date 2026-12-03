import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'

import type { Locator } from 'playwright'

import { IranTalentParser } from './iran-talent.parser'

import {
  COMPANY_SELECTOR,
  IRAN_TALENT_ORIGIN,
  LOCATION_SELECTOR,
  PASSED_DAYS_BUCKETS,
  PASSED_DAYS_SELECTOR,
  SALARY_SELECTOR,
  TITLE_SELECTOR,
} from './iran-talent.constant'

import { EContractType, EProvider } from '../../../types'
import { TODAY } from '../../../constants'
import { IRAN_LOCATION } from '../../constants'

import { getLocatorText } from '../../utilities'
import { convertDaysAgoToJalaliDate } from '../../../utilities'

// --------------------------------------------------
// Module mocks
// --------------------------------------------------

vi.mock('../../utilities', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utilities')>()

  return {
    ...actual,
    getLocatorText: vi.fn(),
  }
})

vi.mock('../../../utilities', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../utilities')>()

  return {
    ...actual,
    convertDaysAgoToJalaliDate: vi.fn(),
  }
})

const getLocatorTextMock = vi.mocked(getLocatorText)

const convertDaysAgoToJalaliDateMock = vi.mocked(convertDaysAgoToJalaliDate)

// --------------------------------------------------
// Constants
// --------------------------------------------------

const JOB_ID = '123456'

const JOB_PATH = `/job/frontend-developer/${JOB_ID}`

const JOB_URL = `${IRAN_TALENT_ORIGIN}${JOB_PATH}`

const MOCK_POSTED_AT = new Date('2026-01-10T10:00:00Z')

// --------------------------------------------------
// Mock types
// --------------------------------------------------

interface SummaryContentOptions {
  href?: string | null
  title?: string
  passedDays?: string
  company?: string
  location?: string
}

// --------------------------------------------------
// Mock helpers
// --------------------------------------------------

const createTextLocator = (): Locator => {
  return {} as Locator
}

const createContentLocator = (href: string | null, children: Record<string, Locator>) => {
  const getAttribute = vi.fn<Locator['getAttribute']>().mockResolvedValue(href)

  const locator = vi.fn<Locator['locator']>().mockImplementation((selector) => {
    if (typeof selector !== 'string') {
      throw new Error('Expected a string selector')
    }

    const child = children[selector]

    if (!child) {
      throw new Error(`Unexpected selector: ${selector}`)
    }

    return child
  })

  const content = {
    getAttribute,
    locator,
  } as unknown as Locator

  return {
    content,
    getAttribute,
    locator,
  }
}

const createSummaryContent = ({
  href = JOB_PATH,
  title = 'Frontend Developer',
  passedDays = '3 days ago',
  company = 'Example Company',
  location = 'Tehran',
}: SummaryContentOptions = {}) => {
  const titleLocator = createTextLocator()
  const passedDaysLocator = createTextLocator()
  const companyLocator = createTextLocator()
  const locationLocator = createTextLocator()

  const texts = new Map<Locator, string>([
    [titleLocator, title],
    [passedDaysLocator, passedDays],
    [companyLocator, company],
    [locationLocator, location],
  ])

  getLocatorTextMock.mockImplementation(async (locator) => {
    const text = texts.get(locator)

    if (text === undefined) {
      throw new Error('Unexpected text locator')
    }

    return text
  })

  const result = createContentLocator(href, {
    [TITLE_SELECTOR]: titleLocator,
    [PASSED_DAYS_SELECTOR]: passedDaysLocator,
    [COMPANY_SELECTOR]: companyLocator,
    [LOCATION_SELECTOR]: locationLocator,
  })

  return {
    ...result,
    titleLocator,
    passedDaysLocator,
    companyLocator,
    locationLocator,
  }
}

const createDetailContent = (salary = '30 - 45 Million Tomans') => {
  const salaryLocator = createTextLocator()

  getLocatorTextMock.mockImplementation(async (locator) => {
    if (locator !== salaryLocator) {
      throw new Error('Unexpected salary locator')
    }

    return salary
  })

  const result = createContentLocator(null, {
    [SALARY_SELECTOR]: salaryLocator,
  })

  return {
    ...result,
    salaryLocator,
  }
}

// --------------------------------------------------
// Tests
// --------------------------------------------------

describe('IranTalentParser', () => {
  let parser: IranTalentParser

  let consoleErrorSpy: MockInstance<Console['error']>

  beforeEach(() => {
    vi.resetAllMocks()

    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    convertDaysAgoToJalaliDateMock.mockReturnValue(MOCK_POSTED_AT)

    parser = new IranTalentParser()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  // ------------------------------------------------
  // parseSummary
  // ------------------------------------------------

  describe('parseSummary', () => {
    describe('complete job summary', () => {
      it('should parse a complete job summary', async () => {
        const { content } = createSummaryContent()

        const result = await parser.parseSummary(content)

        expect(result).toEqual({
          title: 'Frontend Developer',
          url: JOB_URL,
          provider: EProvider.IRAN_TALENT,
          postedAt: MOCK_POSTED_AT,
          contractType: EContractType.FULL_TIME,
          company: {
            fullName: 'Example Company',
          },
          location: {
            country: IRAN_LOCATION,
            province: 'Tehran',
          },
        })
      })

      it('should return IRAN_TALENT as the provider', async () => {
        const { content } = createSummaryContent()

        const result = await parser.parseSummary(content)

        expect(result?.provider).toBe(EProvider.IRAN_TALENT)
      })

      it('should read href from the job card', async () => {
        const { content, getAttribute } = createSummaryContent()

        await parser.parseSummary(content)

        expect(getAttribute).toHaveBeenCalledExactlyOnceWith('href')
      })

      it('should use the correct summary selectors', async () => {
        const { content, locator } = createSummaryContent()

        await parser.parseSummary(content)

        expect(locator).toHaveBeenCalledTimes(4)

        expect(locator).toHaveBeenNthCalledWith(1, TITLE_SELECTOR)

        expect(locator).toHaveBeenNthCalledWith(2, PASSED_DAYS_SELECTOR)

        expect(locator).toHaveBeenNthCalledWith(3, COMPANY_SELECTOR)

        expect(locator).toHaveBeenNthCalledWith(4, LOCATION_SELECTOR)
      })

      it('should read text from the correct locators', async () => {
        const { content, titleLocator, passedDaysLocator, companyLocator, locationLocator } =
          createSummaryContent()

        await parser.parseSummary(content)

        expect(getLocatorTextMock).toHaveBeenCalledTimes(4)

        expect(getLocatorTextMock).toHaveBeenNthCalledWith(1, titleLocator)

        expect(getLocatorTextMock).toHaveBeenNthCalledWith(2, passedDaysLocator)

        expect(getLocatorTextMock).toHaveBeenNthCalledWith(3, companyLocator)

        expect(getLocatorTextMock).toHaveBeenNthCalledWith(4, locationLocator)
      })

      it('should not log an error after successful parsing', async () => {
        const { content } = createSummaryContent()

        await parser.parseSummary(content)

        expect(consoleErrorSpy).not.toHaveBeenCalled()
      })
    })

    // ----------------------------------------------
    // Title
    // ----------------------------------------------

    describe('title', () => {
      it('should extract the job title', async () => {
        const { content } = createSummaryContent({
          title: 'Senior Software Engineer',
        })

        const result = await parser.parseSummary(content)

        expect(result?.title).toBe('Senior Software Engineer')
      })

      it('should trim the job title', async () => {
        const { content } = createSummaryContent({
          title: '   Senior Frontend Developer   ',
        })

        const result = await parser.parseSummary(content)

        expect(result?.title).toBe('Senior Frontend Developer')
      })

      it('should support Persian titles', async () => {
        const { content } = createSummaryContent({
          title: 'برنامه نویس فرانت اند',
        })

        const result = await parser.parseSummary(content)

        expect(result?.title).toBe('برنامه نویس فرانت اند')
      })

      it('should preserve an empty title', async () => {
        const { content } = createSummaryContent({
          title: '',
        })

        const result = await parser.parseSummary(content)

        expect(result?.title).toBe('')
      })

      it('should trim a whitespace-only title', async () => {
        const { content } = createSummaryContent({
          title: '   ',
        })

        const result = await parser.parseSummary(content)

        expect(result?.title).toBe('')
      })
    })

    // ----------------------------------------------
    // URL
    // ----------------------------------------------

    describe('URL', () => {
      it('should convert a relative URL to an absolute URL', async () => {
        const { content } = createSummaryContent({
          href: JOB_PATH,
        })

        const result = await parser.parseSummary(content)

        expect(result?.url).toBe(JOB_URL)
      })

      it('should parse an absolute URL', async () => {
        const { content } = createSummaryContent({
          href: JOB_URL,
        })

        const result = await parser.parseSummary(content)

        expect(result?.url).toBe(JOB_URL)
      })

      it('should remove query parameters from the URL', async () => {
        const { content } = createSummaryContent({
          href: `${JOB_PATH}?utm_source=telegram`,
        })

        const result = await parser.parseSummary(content)

        expect(result?.url).toBe(JOB_URL)
      })

      it('should remove the URL hash', async () => {
        const { content } = createSummaryContent({
          href: `${JOB_PATH}#description`,
        })

        const result = await parser.parseSummary(content)

        expect(result?.url).toBe(JOB_URL)
      })

      it('should remove both query parameters and hash', async () => {
        const { content } = createSummaryContent({
          href: `${JOB_PATH}?source=search#details`,
        })

        const result = await parser.parseSummary(content)

        expect(result?.url).toBe(JOB_URL)
      })

      it('should normalize the URL origin', async () => {
        const { content } = createSummaryContent({
          href: `https://example.com${JOB_PATH}`,
        })

        const result = await parser.parseSummary(content)

        expect(result?.url).toBe(JOB_URL)
      })

      it.each([null, ''])('should return undefined when href is %s', async (href) => {
        const { content } = createSummaryContent({ href })

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should return undefined when the URL is malformed', async () => {
        const { content } = createSummaryContent({
          href: 'http://[',
        })

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should return undefined when the job ID is missing', async () => {
        const { content } = createSummaryContent({
          href: '/',
        })

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should not read other fields when href is missing', async () => {
        const { content, locator } = createSummaryContent({
          href: null,
        })

        await parser.parseSummary(content)

        expect(locator).not.toHaveBeenCalled()
        expect(getLocatorTextMock).not.toHaveBeenCalled()

        expect(convertDaysAgoToJalaliDateMock).not.toHaveBeenCalled()
      })
    })

    // ----------------------------------------------
    // Passed days and postedAt
    // ----------------------------------------------

    describe('postedAt', () => {
      it('should return the date generated by the date utility', async () => {
        const { content } = createSummaryContent()

        const result = await parser.parseSummary(content)

        expect(result?.postedAt).toEqual(MOCK_POSTED_AT)
      })

      it.each([
        ['3 days ago', '3'],
        ['12 days ago', '12'],
        ['30 days ago', '30'],
        ['۳ روز پیش', '3'],
        ['۱۲ روز پیش', '12'],
        ['۳۰ روز پیش', '30'],
        ['  5 days ago  ', '5'],
        ['  ۵ روز پیش  ', '5'],
        ['7', '7'],
        ['۷', '7'],
        ['0 days ago', '0'],
      ])('should convert "%s" to "%s"', async (passedDays, expected) => {
        const { content } = createSummaryContent({
          passedDays,
        })

        await parser.parseSummary(content)

        expect(convertDaysAgoToJalaliDateMock).toHaveBeenCalledExactlyOnceWith(expected)
      })

      it.each(['', '   ', 'unknown publication date'])(
        'should use TODAY when the passed days value is "%s"',
        async (passedDays) => {
          const { content } = createSummaryContent({
            passedDays,
          })

          await parser.parseSummary(content)

          expect(convertDaysAgoToJalaliDateMock).toHaveBeenCalledExactlyOnceWith(TODAY)
        },
      )

      it.each(Object.entries(PASSED_DAYS_BUCKETS))(
        'should map the bucket "%s" to "%s"',
        async (label, expected) => {
          const { content } = createSummaryContent({
            passedDays: label,
          })

          await parser.parseSummary(content)

          expect(convertDaysAgoToJalaliDateMock).toHaveBeenCalledExactlyOnceWith(expected)
        },
      )

      it.each(Object.entries(PASSED_DAYS_BUCKETS))(
        'should trim the bucket label "%s" before lookup',
        async (label, expected) => {
          const { content } = createSummaryContent({
            passedDays: `   ${label}   `,
          })

          await parser.parseSummary(content)

          expect(convertDaysAgoToJalaliDateMock).toHaveBeenCalledExactlyOnceWith(expected)
        },
      )

      it('should call the date utility only once', async () => {
        const { content } = createSummaryContent()

        await parser.parseSummary(content)

        expect(convertDaysAgoToJalaliDateMock).toHaveBeenCalledTimes(1)
      })

      it('should return undefined when date conversion fails', async () => {
        const { content } = createSummaryContent()

        convertDaysAgoToJalaliDateMock.mockImplementationOnce(() => {
          throw new Error('Date conversion failed')
        })

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })
    })

    // ----------------------------------------------
    // Company
    // ----------------------------------------------

    describe('company', () => {
      it('should extract the company name', async () => {
        const { content } = createSummaryContent({
          company: 'Snapp',
        })

        const result = await parser.parseSummary(content)

        expect(result?.company).toEqual({
          fullName: 'Snapp',
        })
      })

      it('should trim the company name', async () => {
        const { content } = createSummaryContent({
          company: '   Example Company   ',
        })

        const result = await parser.parseSummary(content)

        expect(result?.company).toEqual({
          fullName: 'Example Company',
        })
      })

      it('should support Persian company names', async () => {
        const { content } = createSummaryContent({
          company: 'شرکت توسعه نرم افزار',
        })

        const result = await parser.parseSummary(content)

        expect(result?.company).toEqual({
          fullName: 'شرکت توسعه نرم افزار',
        })
      })

      it('should preserve a bilingual company name', async () => {
        const { content } = createSummaryContent({
          company: 'اسنپ | Snapp',
        })

        const result = await parser.parseSummary(content)

        expect(result?.company).toEqual({
          fullName: 'اسنپ | Snapp',
        })
      })

      it.each(['', '   '])('should handle an empty company name: "%s"', async (company) => {
        const { content } = createSummaryContent({ company })

        const result = await parser.parseSummary(content)

        expect(result?.company).toEqual({
          fullName: '',
        })
      })

      it('should not create separate Persian or English names', async () => {
        const { content } = createSummaryContent({
          company: 'اسنپ | Snapp',
        })

        const result = await parser.parseSummary(content)

        expect(result?.company).not.toHaveProperty('persianName')

        expect(result?.company).not.toHaveProperty('englishName')
      })
    })

    // ----------------------------------------------
    // Location
    // ----------------------------------------------

    describe('location', () => {
      it('should extract the location', async () => {
        const { content } = createSummaryContent({
          location: 'Tehran',
        })

        const result = await parser.parseSummary(content)

        expect(result?.location).toEqual({
          country: IRAN_LOCATION,
          province: 'Tehran',
        })
      })

      it('should use IRAN_LOCATION as the country', async () => {
        const { content } = createSummaryContent({
          location: 'Tabriz',
        })

        const result = await parser.parseSummary(content)

        expect(result?.location.country).toBe(IRAN_LOCATION)
      })

      it('should trim the location', async () => {
        const { content } = createSummaryContent({
          location: '   Tabriz   ',
        })

        const result = await parser.parseSummary(content)

        expect(result?.location.province).toBe('Tabriz')
      })

      it.each(['Tehran', 'Tabriz', 'Shiraz', 'Mashhad', 'Isfahan', 'تهران', 'تبریز'])(
        'should store "%s" in the province field',
        async (location) => {
          const { content } = createSummaryContent({ location })

          const result = await parser.parseSummary(content)

          expect(result?.location).toEqual({
            country: IRAN_LOCATION,
            province: location,
          })
        },
      )

      it.each(['', '   '])('should handle an empty location: "%s"', async (location) => {
        const { content } = createSummaryContent({ location })

        const result = await parser.parseSummary(content)

        expect(result?.location).toEqual({
          country: IRAN_LOCATION,
          province: '',
        })
      })

      it('should preserve a compound location', async () => {
        const { content } = createSummaryContent({
          location: 'Tehran, Iran',
        })

        const result = await parser.parseSummary(content)

        expect(result?.location.province).toBe('Tehran, Iran')
      })
    })

    // ----------------------------------------------
    // Contract type
    // ----------------------------------------------

    describe('contract type', () => {
      it('should use FULL_TIME by default', async () => {
        const { content } = createSummaryContent()

        const result = await parser.parseSummary(content)

        expect(result?.contractType).toBe(EContractType.FULL_TIME)
      })

      it('should use FULL_TIME when the map is empty', async () => {
        parser = new IranTalentParser(new Map())

        const { content } = createSummaryContent()

        const result = await parser.parseSummary(content)

        expect(result?.contractType).toBe(EContractType.FULL_TIME)
      })

      it.each(Object.values(EContractType))(
        'should return the mapped contract type: %s',
        async (contractType) => {
          parser = new IranTalentParser(new Map<string, EContractType>([[JOB_ID, contractType]]))

          const { content } = createSummaryContent()

          const result = await parser.parseSummary(content)

          expect(result?.contractType).toBe(contractType)
        },
      )

      it('should use FULL_TIME when the job ID is not in the map', async () => {
        parser = new IranTalentParser(
          new Map<string, EContractType>([['999999', EContractType.FULL_TIME]]),
        )

        const { content } = createSummaryContent()

        const result = await parser.parseSummary(content)

        expect(result?.contractType).toBe(EContractType.FULL_TIME)
      })

      it('should use the job ID extracted from the URL', async () => {
        const contractTypes = new Map<string, EContractType>([[JOB_ID, EContractType.FULL_TIME]])

        const getSpy = vi.spyOn(contractTypes, 'get')

        parser = new IranTalentParser(contractTypes)

        const { content } = createSummaryContent()

        await parser.parseSummary(content)

        expect(getSpy).toHaveBeenCalledExactlyOnceWith(JOB_ID)
      })

      it('should extract the job ID without query parameters', async () => {
        const contractTypes = new Map<string, EContractType>()

        const getSpy = vi.spyOn(contractTypes, 'get')

        parser = new IranTalentParser(contractTypes)

        const { content } = createSummaryContent({
          href: `${JOB_PATH}?source=search#description`,
        })

        await parser.parseSummary(content)

        expect(getSpy).toHaveBeenCalledExactlyOnceWith(JOB_ID)
      })

      it('should not modify the contract types map', async () => {
        const contractTypes = new Map<string, EContractType>([[JOB_ID, EContractType.FULL_TIME]])

        const originalEntries = [...contractTypes.entries()]

        parser = new IranTalentParser(contractTypes)

        const { content } = createSummaryContent()

        await parser.parseSummary(content)

        expect([...contractTypes.entries()]).toEqual(originalEntries)
      })

      it('should look up different job IDs independently', async () => {
        const secondJobId = '654321'

        const contractTypes = new Map<string, EContractType>()

        const getSpy = vi.spyOn(contractTypes, 'get')

        parser = new IranTalentParser(contractTypes)

        const first = createSummaryContent()

        await parser.parseSummary(first.content)

        const second = createSummaryContent({
          href: `/job/backend-developer/${secondJobId}`,
        })

        await parser.parseSummary(second.content)

        expect(getSpy).toHaveBeenNthCalledWith(1, JOB_ID)
        expect(getSpy).toHaveBeenNthCalledWith(2, secondJobId)
      })
    })

    // ----------------------------------------------
    // Error handling
    // ----------------------------------------------

    describe('error handling', () => {
      it('should handle getAttribute errors', async () => {
        const { content, getAttribute } = createSummaryContent()

        getAttribute.mockRejectedValueOnce(new Error('Failed to read href'))

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should handle locator errors', async () => {
        const { content, locator } = createSummaryContent()

        locator.mockImplementationOnce(() => {
          throw new Error('Locator not found')
        })

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should handle title extraction errors', async () => {
        const { content } = createSummaryContent()

        getLocatorTextMock.mockRejectedValueOnce(new Error('Failed to read title'))

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should handle passed days extraction errors', async () => {
        const { content } = createSummaryContent()

        getLocatorTextMock
          .mockResolvedValueOnce('Frontend Developer')
          .mockRejectedValueOnce(new Error('Failed to read passed days'))

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should handle company extraction errors', async () => {
        const { content } = createSummaryContent()

        getLocatorTextMock
          .mockResolvedValueOnce('Frontend Developer')
          .mockResolvedValueOnce('3 days ago')
          .mockRejectedValueOnce(new Error('Failed to read company'))

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should handle location extraction errors', async () => {
        const { content } = createSummaryContent()

        getLocatorTextMock
          .mockResolvedValueOnce('Frontend Developer')
          .mockResolvedValueOnce('3 days ago')
          .mockResolvedValueOnce('Example Company')
          .mockRejectedValueOnce(new Error('Failed to read location'))

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should handle contract type lookup errors', async () => {
        const contractTypes = new Map<string, EContractType>()

        vi.spyOn(contractTypes, 'get').mockImplementationOnce(() => {
          throw new Error('Contract type lookup failed')
        })

        parser = new IranTalentParser(contractTypes)

        const { content } = createSummaryContent()

        const result = await parser.parseSummary(content)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should log the summary parser error message', async () => {
        const { content } = createSummaryContent({
          href: null,
        })

        await parser.parseSummary(content)

        expect(consoleErrorSpy).toHaveBeenCalledWith(
          'IranTalent parser has been occurred an Error!',
        )
      })

      it('should stop parsing after the first error', async () => {
        const { content } = createSummaryContent()

        getLocatorTextMock.mockRejectedValueOnce(new Error('Title extraction failed'))

        await parser.parseSummary(content)

        expect(getLocatorTextMock).toHaveBeenCalledTimes(1)

        expect(convertDaysAgoToJalaliDateMock).not.toHaveBeenCalled()
      })

      it('should recover and parse another job after an error', async () => {
        const invalid = createSummaryContent({
          href: null,
        })

        const invalidResult = await parser.parseSummary(invalid.content)

        expect(invalidResult).toBeUndefined()

        const valid = createSummaryContent()

        const validResult = await parser.parseSummary(valid.content)

        expect(validResult?.title).toBe('Frontend Developer')
      })
    })
  })

  // ------------------------------------------------
  // parseDetail
  // ------------------------------------------------

  describe('parseDetail', () => {
    describe('complete job detail', () => {
      it('should parse a complete job detail', async () => {
        const { content } = createDetailContent('30 - 45 Million Tomans')

        const result = await parser.parseDetail(content, JOB_URL)

        expect(result).toEqual({
          applicationUrl: JOB_URL,
          salary: {
            raw: '30 - 45 Million Tomans',
          },
        })
      })

      it('should use the correct salary selector', async () => {
        const { content, locator } = createDetailContent()

        await parser.parseDetail(content, JOB_URL)

        expect(locator).toHaveBeenCalledExactlyOnceWith(SALARY_SELECTOR)
      })

      it('should read the salary locator text', async () => {
        const { content, salaryLocator } = createDetailContent()

        await parser.parseDetail(content, JOB_URL)

        expect(getLocatorTextMock).toHaveBeenCalledExactlyOnceWith(salaryLocator)
      })

      it('should not read href from the content', async () => {
        const { content, getAttribute } = createDetailContent()

        await parser.parseDetail(content, JOB_URL)

        expect(getAttribute).not.toHaveBeenCalled()
      })

      it('should not call the date conversion utility', async () => {
        const { content } = createDetailContent()

        await parser.parseDetail(content, JOB_URL)

        expect(convertDaysAgoToJalaliDateMock).not.toHaveBeenCalled()
      })

      it('should not log an error after successful parsing', async () => {
        const { content } = createDetailContent()

        await parser.parseDetail(content, JOB_URL)

        expect(consoleErrorSpy).not.toHaveBeenCalled()
      })
    })

    // ----------------------------------------------
    // Salary
    // ----------------------------------------------

    describe('salary', () => {
      it.each([
        '30 - 45 Million Tomans',
        'Above 60 Million Tomans',
        'Less than 20 Million Tomans',
        'Negotiable',
        'توافقی',
        '۳۰ تا ۴۵ میلیون تومان',
        '30,000,000',
        '۳۰٬۰۰۰٬۰۰۰',
        'Not specified',
        '   30 Million Tomans   ',
        '',
        '   ',
      ])('should preserve the raw salary: "%s"', async (salary) => {
        const { content } = createDetailContent(salary)

        const result = await parser.parseDetail(content, JOB_URL)

        expect(result?.salary).toEqual({
          raw: salary,
        })
      })

      it('should return a salary object when salary is empty', async () => {
        const { content } = createDetailContent('')

        const result = await parser.parseDetail(content, JOB_URL)

        expect(result?.salary).toBeDefined()

        expect(result?.salary).toEqual({
          raw: '',
        })
      })

      it('should not add extra salary properties', async () => {
        const { content } = createDetailContent()

        const result = await parser.parseDetail(content, JOB_URL)

        expect(Object.keys(result?.salary ?? {})).toEqual(['raw'])
      })
    })

    // ----------------------------------------------
    // Application URL
    // ----------------------------------------------

    describe('application URL', () => {
      it('should preserve the provided application URL', async () => {
        const { content } = createDetailContent()

        const result = await parser.parseDetail(content, JOB_URL)

        expect(result?.applicationUrl).toBe(JOB_URL)
      })

      it('should preserve URL query parameters', async () => {
        const { content } = createDetailContent()

        const url = `${JOB_URL}?source=search`

        const result = await parser.parseDetail(content, url)

        expect(result?.applicationUrl).toBe(url)
      })

      it('should preserve the URL hash', async () => {
        const { content } = createDetailContent()

        const url = `${JOB_URL}#description`

        const result = await parser.parseDetail(content, url)

        expect(result?.applicationUrl).toBe(url)
      })

      it('should preserve an empty application URL', async () => {
        const { content } = createDetailContent()

        const result = await parser.parseDetail(content, '')

        expect(result?.applicationUrl).toBe('')
      })

      it('should preserve a relative application URL', async () => {
        const { content } = createDetailContent()

        const result = await parser.parseDetail(content, JOB_PATH)

        expect(result?.applicationUrl).toBe(JOB_PATH)
      })

      it('should preserve an invalid application URL', async () => {
        const { content } = createDetailContent()

        const result = await parser.parseDetail(content, 'invalid-url')

        expect(result?.applicationUrl).toBe('invalid-url')
      })
    })

    // ----------------------------------------------
    // Error handling
    // ----------------------------------------------

    describe('error handling', () => {
      it('should return undefined when the salary locator fails', async () => {
        const { content, locator } = createDetailContent()

        locator.mockImplementationOnce(() => {
          throw new Error('Salary locator not found')
        })

        const result = await parser.parseDetail(content, JOB_URL)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should return undefined when salary extraction fails', async () => {
        const { content } = createDetailContent()

        getLocatorTextMock.mockRejectedValueOnce(new Error('Salary extraction failed'))

        const result = await parser.parseDetail(content, JOB_URL)

        expect(result).toBeUndefined()
        expect(consoleErrorSpy).toHaveBeenCalledTimes(1)
      })

      it('should log the original detail parsing error', async () => {
        const { content } = createDetailContent()

        const error = new Error('Salary extraction failed')

        getLocatorTextMock.mockRejectedValueOnce(error)

        await parser.parseDetail(content, JOB_URL)

        expect(consoleErrorSpy).toHaveBeenCalledWith(
          'IranTalent detail parser has been occurred an Error!',
          { error },
        )
      })

      it('should handle non-Error rejection values', async () => {
        const { content } = createDetailContent()

        getLocatorTextMock.mockRejectedValueOnce('Unexpected failure')

        const result = await parser.parseDetail(content, JOB_URL)

        expect(result).toBeUndefined()

        expect(consoleErrorSpy).toHaveBeenCalledWith(
          'IranTalent detail parser has been occurred an Error!',
          {
            error: 'Unexpected failure',
          },
        )
      })

      it('should recover after a detail parsing error', async () => {
        const { content } = createDetailContent()

        getLocatorTextMock.mockRejectedValueOnce(new Error('Temporary error'))

        const firstResult = await parser.parseDetail(content, JOB_URL)

        expect(firstResult).toBeUndefined()

        const secondResult = await parser.parseDetail(content, JOB_URL)

        expect(secondResult).toEqual({
          applicationUrl: JOB_URL,
          salary: {
            raw: '30 - 45 Million Tomans',
          },
        })
      })
    })
  })
})
