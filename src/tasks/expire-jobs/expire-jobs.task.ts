import type { IJobRepository } from '../../repositories/job'

const DAY_IN_MS = 24 * 60 * 60 * 1000
const DEFAULT_TTL_DAYS = 30

export class ExpireJobsTask {
  constructor(
    private readonly repository: IJobRepository,
    private readonly ttlDays = DEFAULT_TTL_DAYS,
  ) {}

  async run(): Promise<number> {
    const cutoff = new Date(Date.now() - this.ttlDays * DAY_IN_MS)
    const expired = await this.repository.expireOlderThan(cutoff)

    // eslint-disable-next-line no-console
    console.log('Expired stale jobs.', { cutoff: cutoff.toISOString(), expired })

    return expired
  }
}
