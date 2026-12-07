import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { IJobService } from '../../../services'
import { EContractType, EJobStatus, EProvider, type IJob } from '../../../types'
import { CONTRACT_TYPE_MAP, PAGINATION_LIMIT, PROVIDER_MAP } from '../../constants'
import type { TelegramContextType } from '../../telegram.model'
import { JobRenderer } from './job.render'

const mocks = vi.hoisted(() => ({
  createFilterKeyboard: vi.fn(),
  createListKeyboard: vi.fn(),
  createPaginationKeyboard: vi.fn(),
  formatList: vi.fn(),
  append: vi.fn(),
}))

vi.mock('../../keyboards', () => ({
  JobFilterKeyboard: class {
    create = mocks.createFilterKeyboard
  },
  JobListKeyboard: class {
    create = mocks.createListKeyboard
  },
  PaginationKeyboard: class {
    create = mocks.createPaginationKeyboard
  },
}))

vi.mock('../../formatters', () => ({
  JobFormatter: class {
    formatList = mocks.formatList
  },
}))

const JOB: IJob = {
  id: 'job-1',
  title: 'Frontend Developer',
  url: 'https://example.com/job/1',
  provider: EProvider.JOB_VISION,
  contractType: EContractType.FULL_TIME,
  status: EJobStatus.ACTIVE,
  createdAt: new Date(),
  updatedAt: new Date(),
  company: {
    fullName: 'Example Company',
  },
  location: {
    country: 'Iran',
    province: 'Tehran',
  },
}

const JOBS: IJob[] = [JOB]
const MESSAGE = 'Formatted job list'
const EMPTY_MESSAGE = 'متاسفانه شغلی یافت نشد!'

const filterKeyboard = { append: mocks.append }
const listKeyboard = {}
const paginationKeyboard = {}

const messageOptions = {
  reply_markup: filterKeyboard,
  parse_mode: 'HTML',
  link_preview_options: {
    is_disabled: true,
  },
}

describe('JobRenderer', () => {
  const getJobs = vi.fn<IJobService['getJobs']>()
  const count = vi.fn<IJobService['count']>()

  const reply = vi.fn<(message: string) => Promise<void>>()
  const editMessageText = vi.fn()

  const service = {
    getJobs,
    count,
  } as unknown as IJobService

  const createContext = (
    jobFilter: TelegramContextType['session']['jobFilter'] = {},
  ): TelegramContextType =>
    ({
      session: { jobFilter },
      reply,
      editMessageText,
    }) as unknown as TelegramContextType

  let renderer: JobRenderer

  beforeEach(() => {
    vi.resetAllMocks()

    getJobs.mockResolvedValue(JOBS)
    count.mockResolvedValue(PAGINATION_LIMIT * 3)

    mocks.createFilterKeyboard.mockReturnValue(filterKeyboard)
    mocks.createListKeyboard.mockReturnValue(listKeyboard)
    mocks.createPaginationKeyboard.mockReturnValue(paginationKeyboard)
    mocks.formatList.mockReturnValue(MESSAGE)

    renderer = new JobRenderer(service)
  })

  it('should fetch the first page by default', async () => {
    await renderer.render(createContext())

    expect(getJobs).toHaveBeenCalledWith(1, PAGINATION_LIMIT, {})
  })

  it('should reply with the formatted job list', async () => {
    await renderer.render(createContext())

    expect(reply).toHaveBeenCalledExactlyOnceWith(MESSAGE, messageOptions)

    expect(editMessageText).not.toHaveBeenCalled()
  })

  it('should edit the existing message when edit is enabled', async () => {
    await renderer.render(createContext(), 2, true)

    expect(editMessageText).toHaveBeenCalledExactlyOnceWith(MESSAGE, messageOptions)

    expect(reply).not.toHaveBeenCalled()
  })

  it('should reply with an empty message when no jobs exist', async () => {
    getJobs.mockResolvedValue([])

    await renderer.render(createContext())

    expect(reply).toHaveBeenCalledExactlyOnceWith(EMPTY_MESSAGE)
    expect(editMessageText).not.toHaveBeenCalled()
    expect(count).not.toHaveBeenCalled()
    expect(mocks.formatList).not.toHaveBeenCalled()
  })

  it('should clear the keyboard when editing an empty result', async () => {
    getJobs.mockResolvedValue([])

    await renderer.render(createContext(), 1, true)

    expect(editMessageText).toHaveBeenCalledExactlyOnceWith(EMPTY_MESSAGE, {
      reply_markup: {
        inline_keyboard: [],
      },
    })

    expect(reply).not.toHaveBeenCalled()
    expect(count).not.toHaveBeenCalled()
  })

  it('should calculate the total number of pages correctly', async () => {
    count.mockResolvedValue(PAGINATION_LIMIT * 2 + 1)

    await renderer.render(createContext(), 2)

    expect(mocks.createPaginationKeyboard).toHaveBeenCalledWith(2, 3)

    expect(mocks.formatList).toHaveBeenCalledWith(JOBS, 2, 3)
  })

  it('should create and append all keyboards', async () => {
    await renderer.render(createContext(), 2)

    expect(mocks.createFilterKeyboard).toHaveBeenCalledWith(2)
    expect(mocks.createListKeyboard).toHaveBeenCalledWith(JOBS, 2)
    expect(mocks.createPaginationKeyboard).toHaveBeenCalledWith(2, 3)

    expect(mocks.append).toHaveBeenCalledTimes(2)
    expect(mocks.append).toHaveBeenNthCalledWith(1, listKeyboard)
    expect(mocks.append).toHaveBeenNthCalledWith(2, paginationKeyboard)
  })

  it('should pass the selected filters to the service', async () => {
    const filter = {
      contractType: EContractType.FULL_TIME,
      provider: EProvider.JOB_VISION,
    }

    await renderer.render(createContext(filter), 2)

    expect(getJobs).toHaveBeenCalledWith(2, PAGINATION_LIMIT, filter)

    expect(count).toHaveBeenCalledWith(filter)
  })

  it.each([
    {
      filter: {
        contractType: EContractType.FULL_TIME,
      },
      expected: [`نوع قرارداد: <b>${CONTRACT_TYPE_MAP[EContractType.FULL_TIME]}</b>`],
    },
    {
      filter: {
        provider: EProvider.JOB_VISION,
      },
      expected: [`منبع: <b>${PROVIDER_MAP[EProvider.JOB_VISION]}</b>`],
    },
    {
      filter: {
        contractType: EContractType.FULL_TIME,
        provider: EProvider.JOB_VISION,
      },
      expected: [
        `نوع قرارداد: <b>${CONTRACT_TYPE_MAP[EContractType.FULL_TIME]}</b>`,
        `منبع: <b>${PROVIDER_MAP[EProvider.JOB_VISION]}</b>`,
      ],
    },
  ])('should display the selected filters: $filter', async ({ filter, expected }) => {
    await renderer.render(createContext(filter))

    const message = reply.mock.calls[0]?.[0]

    expect(message).toContain('فیلترهای انتخاب شده:')

    for (const text of expected) {
      expect(message).toContain(text)
    }

    expect(message).toContain(MESSAGE)
  })

  it('should not display filter information when no filters are selected', async () => {
    await renderer.render(createContext())

    expect(reply).toHaveBeenCalledWith(MESSAGE, messageOptions)
  })

  it('should propagate service errors', async () => {
    const error = new Error('Database connection failed')

    getJobs.mockRejectedValueOnce(error)

    await expect(renderer.render(createContext())).rejects.toThrow(error)

    expect(reply).not.toHaveBeenCalled()
    expect(editMessageText).not.toHaveBeenCalled()
  })
})
