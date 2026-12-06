import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JOB_POSTING_TIMEZONE } from '../../crawlers/constants'
import { JobExpirationScheduler } from './job-expiration.scheduler'

const { scheduleMock } = vi.hoisted(() => ({ scheduleMock: vi.fn() }))

vi.mock('node-cron', () => ({
  default: { schedule: scheduleMock },
}))

describe('JobExpirationScheduler', () => {
  const runMock = vi.fn<() => Promise<number>>()
  const task = { run: runMock }

  beforeEach(() => {
    vi.clearAllMocks()
    runMock.mockResolvedValue(0)
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('schedules expiration with the timezone', () => {
    new JobExpirationScheduler(task).start()

    expect(scheduleMock).toHaveBeenCalledWith('0 3 * * *', expect.any(Function), {
      timezone: JOB_POSTING_TIMEZONE,
    })
  })

  it('reads the schedule time from the environment', () => {
    vi.stubEnv('JOB_EXPIRATION_SCHEDULE_TIME', '0 5 * * *')

    new JobExpirationScheduler(task).start()

    expect(scheduleMock).toHaveBeenCalledWith('0 5 * * *', expect.any(Function), {
      timezone: JOB_POSTING_TIMEZONE,
    })
  })

  it('runs the task when the cron callback fires', async () => {
    new JobExpirationScheduler(task).start()
    const callback = scheduleMock.mock.calls[0][1] as () => Promise<void>
    await callback()

    expect(runMock).toHaveBeenCalledOnce()
  })
})
