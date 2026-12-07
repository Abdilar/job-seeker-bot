import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IJobRepository } from '../../repositories/job'
import { ExpireJobsTask } from './expire-jobs.task'

describe('ExpireJobsTask', () => {
  const expireOlderThanMock = vi.fn<IJobRepository['expireOlderThan']>()
  const repository = {
    expireOlderThan: expireOlderThanMock,
  } as unknown as IJobRepository

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-21T10:00:00.000Z'))
    expireOlderThanMock.mockResolvedValue(0)
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('expires jobs older than the configured TTL', async () => {
    expireOlderThanMock.mockResolvedValue(12)
    const task = new ExpireJobsTask(repository, 30)

    const expired = await task.run()

    expect(expireOlderThanMock).toHaveBeenCalledWith(new Date('2026-10-22T10:00:00.000Z'))
    expect(expired).toBe(12)
  })

  it('supports a different TTL', async () => {
    const task = new ExpireJobsTask(repository, 7)

    await task.run()

    expect(expireOlderThanMock).toHaveBeenCalledWith(new Date('2026-11-14T10:00:00.000Z'))
  })
})
