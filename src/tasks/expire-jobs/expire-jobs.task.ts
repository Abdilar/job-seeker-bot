import { DAY_IN_MS } from '../../constants'
import type { IJobRepository } from '../../repositories/job'

export class ExpireJobsTask {
  constructor(
    private readonly repository: IJobRepository,
    private readonly ttlDays = 30,
  ) {}

  async run(): Promise<number> {
    const cutoff = new Date(Date.now() - this.ttlDays * DAY_IN_MS)
    const expired = await this.repository.expireOlderThan(cutoff)

    // eslint-disable-next-line no-console
    console.log('Expired stale jobs.', { cutoff: cutoff.toISOString(), expired })

    return expired
  }
}
