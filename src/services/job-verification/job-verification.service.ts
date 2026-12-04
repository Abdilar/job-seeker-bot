import { MINUTE_IN_MS } from '../../constants'
import type { IJobLinkChecker } from '../../crawlers/verification'
import type { IJobRepository } from '../../repositories/job'
import { EJobStatus, type IJob } from '../../types'
import type { IJobVerificationService } from './job-verification.model'

export class JobVerificationService implements IJobVerificationService {
  constructor(
    private readonly repository: IJobRepository,
    private readonly checker: IJobLinkChecker,
    private readonly cacheMinutes = 360,
  ) {}

  async verify(job: IJob): Promise<IJob> {
    if (job.status !== EJobStatus.ACTIVE || !this.checker.supports(job.provider)) {
      return job
    }

    if (this.isFresh(job)) {
      return job
    }

    const check = await this.checker.check(job.url)

    if (!check.status) {
      await this.repository.touchVerification(job.id, check.checkedAt)

      return { ...job, lastVerifiedAt: check.checkedAt }
    }

    await this.repository.updateVerification(job.id, {
      status: check.status,
      checkedAt: check.checkedAt,
    })

    return {
      ...job,
      status: check.status,
      lastVerifiedAt: check.checkedAt,
    }
  }

  private isFresh(job: IJob): boolean {
    if (!job.lastVerifiedAt) {
      return false
    }

    return Date.now() - job.lastVerifiedAt.getTime() < this.cacheMinutes * MINUTE_IN_MS
  }
}
