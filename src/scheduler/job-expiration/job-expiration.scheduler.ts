import cron from 'node-cron'
import { JOB_POSTING_TIMEZONE } from '../../crawlers/constants'
import type { ExpireJobsTask } from '../../tasks'

export class JobExpirationScheduler {
  constructor(private readonly expireJobs: Pick<ExpireJobsTask, 'run'>) {}

  start(): void {
    const scheduleTime = process.env.JOB_EXPIRATION_SCHEDULE_TIME || '0 3 * * *'

    cron.schedule(
      scheduleTime,
      async () => {
        try {
          await this.expireJobs.run()
        } catch (error) {
          // eslint-disable-next-line no-console
          console.error('Job expiration failed:', error)
        }
      },
      {
        timezone: JOB_POSTING_TIMEZONE,
      },
    )

    // eslint-disable-next-line no-console
    console.log(`Job expiration scheduler started with "${scheduleTime}".`)
  }
}
