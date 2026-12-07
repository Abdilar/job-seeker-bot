import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { IJobRepository } from '../../repositories/job'
import { EContractType, EJobStatus, EProvider, type ICrawledJob, type IJob } from '../../types'
import { JobService } from './job.service'

const crawledJob: ICrawledJob = {
  title: 'Frontend Developer',
  url: 'https://example.com/job/1',
  contractType: EContractType.FULL_TIME,
  provider: EProvider.JOB_VISION,
  company: {
    fullName: 'Example Company',
  },
  location: {
    country: 'Iran',
    province: 'Tehran',
  },
}

const job: IJob = {
  ...crawledJob,
  id: 'job-1',
  status: EJobStatus.ACTIVE,
  createdAt: new Date(),
  updatedAt: new Date(),
  detail: undefined,
}

describe('JobService', () => {
  const repository = {
    create: vi.fn(),
    createMany: vi.fn(),
    updateDetail: vi.fn(),
    findPaginated: vi.fn(),
    count: vi.fn(),
  }

  const service = new JobService(repository as unknown as IJobRepository)

  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('should save a valid job', async () => {
    repository.create.mockResolvedValue(job)

    await expect(service.save(crawledJob)).resolves.toEqual(job)

    expect(repository.create).toHaveBeenCalledWith(crawledJob)
  })

  it.each([
    { title: '' },
    { contractType: undefined },
    { company: { fullName: '' } },
    { location: { country: '', province: 'Tehran' } },
    { provider: undefined },
    { url: 'invalid-url' },
  ])('should reject invalid job: %o', (overrides) => {
    const invalidJob = {
      ...crawledJob,
      ...overrides,
    } as ICrawledJob

    expect(service.isValid(invalidJob)).toBe(false)
  })

  it('should accept a valid job', () => {
    expect(service.isValid(crawledJob)).toBe(true)
  })

  it('should not save an invalid job', async () => {
    await expect(service.save({ ...crawledJob, title: '' })).rejects.toThrow(
      'Failed saving job operation!',
    )

    expect(repository.create).not.toHaveBeenCalled()
  })

  it('should handle repository errors when saving a job', async () => {
    repository.create.mockRejectedValue(new Error('Database error'))

    await expect(service.save(crawledJob)).rejects.toThrow('Failed saving job operation!')
  })

  it('should save only valid jobs and return the correct result', async () => {
    repository.createMany.mockResolvedValue(undefined)

    const result = await service.saveAll([crawledJob, { ...crawledJob, title: '' }])

    expect(repository.createMany).toHaveBeenCalledWith([crawledJob])

    expect(result).toEqual({
      total: 2,
      saved: 1,
      failed: 1,
    })
  })

  it('should save job details', async () => {
    const detail = {
      applicationUrl: crawledJob.url,
    }

    repository.updateDetail.mockResolvedValue(job)

    await expect(service.saveJobDetail(job.id, detail)).resolves.toEqual(job)

    expect(repository.updateDetail).toHaveBeenCalledWith(job.id, detail)
  })

  it('should handle errors when updating job details', async () => {
    repository.updateDetail.mockRejectedValue(new Error('Database error'))

    await expect(
      service.saveJobDetail(job.id, {
        applicationUrl: crawledJob.url,
      }),
    ).rejects.toThrow('Failed updating job detail operation!')
  })

  it('should retrieve paginated jobs with filters', async () => {
    const filter = { provider: EProvider.JOB_VISION }

    repository.findPaginated.mockResolvedValue([job])

    await expect(service.getJobs(1, 10, filter)).resolves.toEqual([job])

    expect(repository.findPaginated).toHaveBeenCalledWith(1, 10, filter)
  })
})
