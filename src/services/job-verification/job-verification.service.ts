import type { IJobLinkChecker } from '../../crawlers/verification'
import type { IJobRepository } from '../../repositories/job'
import { EJobStatus, type IJob } from '../../types'
import type { IJobVerificationService } from './job-verification.model'

export class JobVerificationService implements IJobVerificationService {
  constructor(
    private readonly repository: IJobRepository,
    private readonly checker: IJobLinkChecker,
  ) {}

  async verify(job: IJob): Promise<IJob> {
    if (job.status !== EJobStatus.ACTIVE || !this.checker.supports(job.provider)) {
      return job
    }

    const check = await this.checker.check(job.url)

    if (!check.status) {
      return job
    }

    await this.repository.updateVerification(job.id, { status: check.status })

    return { ...job, status: check.status }
  }
}
