import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { IJobLinkChecker } from '../../crawlers/verification'
import type { IJobRepository } from '../../repositories/job'
import { EContractType, EJobStatus, EProvider, type IJob } from '../../types'
import { JobVerificationService } from './job-verification.service'

const createJob = (overrides: Partial<IJob> = {}): IJob => ({
  id: 'job-1',
  title: 'Example',
  url: 'https://example.com/job/1',
  contractType: EContractType.FULL_TIME,
  provider: EProvider.JOB_IN_JA,
  status: EJobStatus.ACTIVE,
  company: { fullName: 'Example' },
  location: { country: 'Iran', province: 'Tehran' },
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
})

describe('JobVerificationService', () => {
  const updateVerificationMock = vi.fn<IJobRepository['updateVerification']>()
  const repository = {
    updateVerification: updateVerificationMock,
  } as unknown as IJobRepository
  const checkMock = vi.fn<IJobLinkChecker['check']>()
  const checker = {
    supports: () => true,
    check: checkMock,
  } as unknown as IJobLinkChecker
  const service = new JobVerificationService(repository, checker)

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('updates the status after a definitive check', async () => {
    const job = createJob()
    checkMock.mockResolvedValue({ status: EJobStatus.REMOVED })

    const result = await service.verify(job)

    expect(updateVerificationMock).toHaveBeenCalledWith(job.id, {
      status: EJobStatus.REMOVED,
    })
    expect(result).toMatchObject({
      status: EJobStatus.REMOVED,
    })
  })

  it('leaves the job unchanged when the check is inconclusive', async () => {
    const job = createJob()
    checkMock.mockResolvedValue({})

    const result = await service.verify(job)

    expect(updateVerificationMock).not.toHaveBeenCalled()
    expect(result).toBe(job)
  })

  it('does not check inactive jobs', async () => {
    const job = createJob({ status: EJobStatus.EXPIRED })

    const result = await service.verify(job)

    expect(result).toBe(job)
    expect(checkMock).not.toHaveBeenCalled()
  })
})
