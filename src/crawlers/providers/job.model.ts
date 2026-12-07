import type { ICrawledJob, IJob } from '../../types'

export interface IJobProvider {
  initializeSummary(): Promise<void>
  getJobs(): Promise<ICrawledJob[]>
  getJobsByCount(count: number): Promise<ICrawledJob[]>
  getJobsWithoutDetail(count?: number): Promise<IJob[]>
  getJobsWithoutDetailByCount(count: number): Promise<IJob[]>
}
