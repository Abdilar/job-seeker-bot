import type { Company, Job, Location } from '@prisma/client'
import type {
  EProvider,
  EJobStatus,
  ICrawledJob,
  ICrawledJobDetail,
  IJob,
  IJobFilter,
} from '../../types'

export type PrismaJobType = Job & {
  company: Company
  location: Location
}

export interface IJobVerificationUpdate {
  status: EJobStatus
}

export interface IJobRepository {
  create(data: ICrawledJob): Promise<IJob>
  createMany(data: Array<ICrawledJob>): Promise<void>
  updateDetail(id: string, data: ICrawledJobDetail): Promise<IJob>
  delete(id: string): Promise<IJob>
  findById(id: string): Promise<IJob | null>
  findByUrl(url: string): Promise<IJob | null>
  findLatestByProvider(provider: EProvider): Promise<IJob | null>
  findAll(): Promise<IJob[]>
  findJobsWithoutDetail(provider: EProvider, count?: number): Promise<IJob[]>
  findPaginated(page: number, limit: number, filter?: IJobFilter): Promise<IJob[]>
  expireOlderThan(cutoff: Date): Promise<number>
  updateVerification(id: string, update: IJobVerificationUpdate): Promise<void>
  exists(url: string): Promise<boolean>
  count(filter?: IJobFilter): Promise<number>
}
