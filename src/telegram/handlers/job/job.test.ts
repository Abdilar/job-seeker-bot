import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from 'grammy'

import type { IJobService, IJobVerificationService } from '../../../services'
import { EContractType, EJobStatus, EProvider, type IJob } from '../../../types'
import type { IJobRenderer } from '../../renders'
import type { TelegramContextType } from '../../telegram.model'
import { JobHandler } from './job.handler'

const mocks = vi.hoisted(() => ({
  formatDetail: vi.fn(),
  createKeyboard: vi.fn(),
}))

vi.mock('../../formatters', () => ({
  JobFormatter: class {
    formatDetail = mocks.formatDetail
  },
}))

vi.mock('../../keyboards', () => ({
  JobDetailsKeyboard: class {
    create = mocks.createKeyboard
  },
}))

const job: IJob = {
  id: 'job-1',
  title: 'Frontend Developer',
  url: 'https://example.com/job/1',
  provider: EProvider.JOB_VISION,
  contractType: EContractType.FULL_TIME,
  status: EJobStatus.ACTIVE,
  createdAt: new Date(),
  updatedAt: new Date(),
  company: { fullName: 'Example Company' },
  location: { country: 'Iran', province: 'Tehran' },
}

describe('JobHandler', () => {
  const getJob = vi.fn<IJobService['getJob']>()
  const render = vi.fn<IJobRenderer['render']>()
  const verify = vi.fn<IJobVerificationService['verify']>()

  const answerCallbackQuery = vi.fn()
  const editMessageText = vi.fn()

  type Handler = (context: TelegramContextType) => Promise<void>

  const command = vi.fn<(name: string, handler: Handler) => void>()
  const callbackQuery = vi.fn<(pattern: RegExp, handler: Handler) => void>()

  const createContext = (match: string[] = []) =>
    ({
      match,
      answerCallbackQuery,
      editMessageText,
    }) as unknown as TelegramContextType

  const handleDetails = (context: TelegramContextType) => callbackQuery.mock.calls[0][1](context)

  const showJobs = (context: TelegramContextType) => callbackQuery.mock.calls[1][1](context)

  beforeEach(() => {
    vi.resetAllMocks()

    getJob.mockResolvedValue(job)
    verify.mockResolvedValue(job)
    mocks.formatDetail.mockReturnValue('Job details')
    mocks.createKeyboard.mockReturnValue({ inline_keyboard: [] })

    const handler = new JobHandler({ getJob } as unknown as IJobService, { render }, { verify })

    handler.register({
      command,
      callbackQuery,
    } as unknown as Bot<TelegramContextType>)
  })

  it('should render jobs when the jobs command is called', async () => {
    const context = createContext()

    expect(command).toHaveBeenCalledWith('jobs', expect.any(Function))

    await command.mock.calls[0][1](context)

    expect(render).toHaveBeenCalledWith(context)
  })

  it('should render the selected page', async () => {
    const context = createContext(['jobs:2', '2'])

    await showJobs(context)

    expect(answerCallbackQuery).toHaveBeenCalledOnce()
    expect(render).toHaveBeenCalledWith(context, 2, true)
  })

  it('should notify the user when the job does not exist', async () => {
    getJob.mockResolvedValue(null)

    await handleDetails(createContext(['jobs:job-1:1', 'job-1', '1']))

    expect(answerCallbackQuery).toHaveBeenCalledWith({
      text: 'این موقعیت شغلی پیدا نشد.',
    })

    expect(editMessageText).not.toHaveBeenCalled()
    expect(verify).not.toHaveBeenCalled()
  })

  it('should display job details and verify the job', async () => {
    await handleDetails(createContext(['jobs:job-1:2', 'job-1', '2']))

    expect(getJob).toHaveBeenCalledWith('job-1')
    expect(answerCallbackQuery).toHaveBeenCalledOnce()
    expect(mocks.formatDetail).toHaveBeenCalledWith(job)
    expect(mocks.createKeyboard).toHaveBeenCalledWith(job.url, 2)
    expect(editMessageText).toHaveBeenCalledExactlyOnceWith('Job details', {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [] },
      link_preview_options: { is_disabled: true },
    })
    expect(verify).toHaveBeenCalledWith(job)
  })

  it('should update the message when verification changes the status', async () => {
    const verifiedJob = {
      ...job,
      status: EJobStatus.EXPIRED,
    }

    let resolveVerification: ((value: IJob) => void) | undefined

    verify.mockReturnValue(
      new Promise<IJob>((resolve) => {
        resolveVerification = resolve
      }),
    )

    await handleDetails(createContext(['jobs:job-1:1', 'job-1', '1']))

    expect(editMessageText).toHaveBeenCalledTimes(1)

    resolveVerification?.(verifiedJob)

    await vi.waitFor(() => {
      expect(mocks.formatDetail).toHaveBeenLastCalledWith(verifiedJob)
      expect(editMessageText).toHaveBeenCalledTimes(2)
    })
  })

  it('should handle verification errors without interrupting the handler', async () => {
    const error = new Error('Verification failed')
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      verify.mockRejectedValue(error)

      await handleDetails(createContext(['jobs:job-1:1', 'job-1', '1']))

      await vi.waitFor(() => {
        expect(consoleSpy).toHaveBeenCalledWith('Job verification failed:', error)
      })

      expect(editMessageText).toHaveBeenCalledTimes(1)
    } finally {
      consoleSpy.mockRestore()
    }
  })
})
