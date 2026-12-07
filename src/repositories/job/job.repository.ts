import type { Prisma } from '@prisma/client'
import {
  EJobStatus as EPrismaJobStatus,
  EProvider as EPrismaProvider,
  EGender as EPrismaGender,
  EEducationLevel as EPrismaEducationLevel,
  EWorkMode as EPrismaWorkMode,
  EVisaSponsorship as EPrismaVisaSponsorship,
} from '@prisma/client'
import type { IJobRepository, IJobVerificationUpdate, PrismaJobType } from './job.model'
import { prisma } from '../../database/prisma'
import type { IJob, ICrawledJob, IJobFilter, ICrawledJobDetail, EProvider } from '../../types'
import { EJobStatus, EProvider as EDomainProvider, EContractType } from '../../types'
import { chunk } from '../../utilities'

const prismaProviderMap: Record<EDomainProvider, EPrismaProvider> = {
  [EDomainProvider.JOB_IN_JA]: EPrismaProvider.JOB_IN_JA,
  [EDomainProvider.E_ESTEKHDAM]: EPrismaProvider.E_ESTEKHDAM,
  [EDomainProvider.LINKED_IN]: EPrismaProvider.LINKED_IN,
  [EDomainProvider.GREENHOUSE]: EPrismaProvider.GREENHOUSE,
  [EDomainProvider.INDEED]: EPrismaProvider.INDEED,
  [EDomainProvider.IRAN_TALENT]: EPrismaProvider.IRAN_TALENT,
  [EDomainProvider.JOB_VISION]: EPrismaProvider.JOB_VISION,
  [EDomainProvider.SEEK]: EPrismaProvider.SEEK,
  [EDomainProvider.WORKDAY]: EPrismaProvider.WORKDAY,
  [EDomainProvider.LEVER]: EPrismaProvider.LEVER,
}

const domainProviderMap: Record<EPrismaProvider, EDomainProvider> = {
  [EPrismaProvider.JOB_IN_JA]: EDomainProvider.JOB_IN_JA,
  [EPrismaProvider.LINKED_IN]: EDomainProvider.LINKED_IN,
  [EPrismaProvider.GREENHOUSE]: EDomainProvider.GREENHOUSE,
  [EPrismaProvider.INDEED]: EDomainProvider.INDEED,
  [EPrismaProvider.IRAN_TALENT]: EDomainProvider.IRAN_TALENT,
  [EPrismaProvider.JOB_VISION]: EDomainProvider.JOB_VISION,
  [EPrismaProvider.SEEK]: EDomainProvider.SEEK,
  [EPrismaProvider.WORKDAY]: EDomainProvider.WORKDAY,
  [EPrismaProvider.LEVER]: EDomainProvider.LEVER,
  [EPrismaProvider.E_ESTEKHDAM]: EDomainProvider.E_ESTEKHDAM,
}

const contractTypeMap: Record<string, EContractType> = {
  [EContractType.FULL_TIME]: EContractType.FULL_TIME,
  [EContractType.PART_TIME]: EContractType.PART_TIME,
}

const jobStatusToPrismaMap: Record<EJobStatus, EPrismaJobStatus> = {
  [EJobStatus.ACTIVE]: EPrismaJobStatus.ACTIVE,
  [EJobStatus.EXPIRED]: EPrismaJobStatus.EXPIRED,
  [EJobStatus.REMOVED]: EPrismaJobStatus.REMOVED,
}

const prismaJobStatusToDomainMap: Record<EPrismaJobStatus, EJobStatus> = {
  [EPrismaJobStatus.ACTIVE]: EJobStatus.ACTIVE,
  [EPrismaJobStatus.EXPIRED]: EJobStatus.EXPIRED,
  [EPrismaJobStatus.REMOVED]: EJobStatus.REMOVED,
}

export class JobRepository implements IJobRepository {
  private convertICrawledJobToJobCreateInput(data: ICrawledJob): Prisma.JobCreateInput {
    const { provider } = data

    return {
      title: data.title,
      url: data.url,
      contractType: data.contractType,
      postedAt: data.postedAt ?? null,
      provider: prismaProviderMap[provider],
      company: {
        connectOrCreate: {
          where: {
            fullName: data.company.fullName,
          },
          create: {
            fullName: data.company.fullName,
            englishName: data.company.englishName ?? null,
            persianName: data.company.persianName ?? null,
          },
        },
      },
      location: {
        connectOrCreate: {
          where: {
            country_province: {
              country: data.location.country,
              province: data.location.province,
            },
          },
          create: {
            country: data.location.country,
            province: data.location.province,
          },
        },
      },
    }
  }

  private convertPrismaJobToIJob(data: PrismaJobType): IJob {
    return {
      ...data,
      contractType: contractTypeMap[data.contractType],
      postedAt: data.postedAt ? new Date(data.postedAt) : undefined,
      provider: domainProviderMap[data.provider],
      status: prismaJobStatusToDomainMap[data.status],
      // createdAt: data.createdAt ? new Date(data.createdAt) : undefined,
      // updatedAt: data.updatedAt ? new Date(data.updatedAt) : undefined,
      company: {
        ...data.company,
        englishName: data.company.englishName ?? undefined,
        persianName: data.company.persianName ?? undefined,
      },
    }
  }

  async create(data: ICrawledJob): Promise<IJob> {
    const result = await prisma.job.upsert({
      where: { url: data.url },
      create: this.convertICrawledJobToJobCreateInput(data),
      update: {
        title: data.title,
        contractType: data.contractType,
        postedAt: data.postedAt,
      },
      include: {
        company: true,
        location: true,
        detail: true,
      },
    })

    return this.convertPrismaJobToIJob(result)
  }

  async createMany(data: ICrawledJob[]): Promise<void> {
    const chunks = chunk(data, 100)

    // eslint-disable-next-line no-console
    console.log('total jobs:', data.length)
    // eslint-disable-next-line no-console
    console.log('total chunks:', chunks.length)

    for (const [index, chunkItem] of chunks.entries()) {
      const startedAt = Date.now()

      // eslint-disable-next-line no-console
      console.log(`processing chunk ${index + 1}/${chunks.length}`, `items: ${chunkItem.length}`)

      try {
        const prismaData = chunkItem.map((job) =>
          prisma.job.upsert({
            where: { url: job.url },
            create: this.convertICrawledJobToJobCreateInput(job),
            update: {
              title: job.title,
              contractType: job.contractType,
              postedAt: job.postedAt,
            },
          }),
        )

        await prisma.$transaction(prismaData)
        // eslint-disable-next-line no-console
        console.log(`chunk ${index + 1} completed in ${Date.now() - startedAt}ms`)
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error(`chunk ${index + 1}/${chunks.length} failed`, error)

        throw error
      }
    }

    // eslint-disable-next-line no-console
    console.log('all chunks completed')
  }

  async updateDetail(id: string, data: ICrawledJobDetail): Promise<IJob> {
    const fields = {
      description: data.description,
      category: data.category,
      gender: data.gender ? EPrismaGender[data.gender] : undefined,
      responsibilities: data.responsibilities,
      requirements: data.requirements,
      preferredQualifications: data.preferredQualifications,
      benefits: data.benefits,
      skills: data.skills,
      education: data.education ? EPrismaEducationLevel[data.education] : undefined,
      workMode: data.workMode ? EPrismaWorkMode[data.workMode] : undefined,
      visaSponsorship: data.visaSponsorship
        ? EPrismaVisaSponsorship[data.visaSponsorship]
        : undefined,
      applicationUrl: data.applicationUrl,
    }

    const experience = data.experience
      ? {
          raw: data.experience.raw,
          minYears: data.experience.minYears,
          maxYears: data.experience.maxYears,
        }
      : undefined

    const result = await prisma.job.update({
      where: { id },
      data: {
        detail: {
          upsert: {
            create: {
              ...fields,
              ...(experience && {
                experience: {
                  create: experience,
                },
              }),
            },
            update: {
              ...fields,
              ...(experience && {
                experience: {
                  upsert: {
                    create: experience,
                    update: experience,
                  },
                },
              }),
            },
          },
        },
      },
      include: {
        company: true,
        location: true,
        detail: {
          include: {
            experience: true,
          },
        },
      },
    })

    return this.convertPrismaJobToIJob(result)
  }

  async delete(id: string): Promise<IJob> {
    const result = await prisma.job.delete({
      where: { id },
      include: { company: true, location: true, detail: true },
    })
    return this.convertPrismaJobToIJob(result)
  }

  async findById(id: string): Promise<IJob | null> {
    const job = await prisma.job.findUnique({
      where: { id },
      include: { company: true, location: true, detail: true },
    })

    if (!job) {
      return null
    }

    return this.convertPrismaJobToIJob(job)
  }

  async findByUrl(url: string): Promise<IJob | null> {
    const job = await prisma.job.findUnique({
      where: { url },
      include: { company: true, location: true, detail: true },
    })

    if (!job) {
      return null
    }

    return this.convertPrismaJobToIJob(job)
  }

  async findLatestByProvider(provider: EDomainProvider): Promise<IJob | null> {
    const job = await prisma.job.findFirst({
      where: {
        provider: prismaProviderMap[provider],
      },
      orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
      include: { company: true, location: true, detail: true },
    })

    if (!job) return null

    return this.convertPrismaJobToIJob(job)
  }

  async findAll(): Promise<IJob[]> {
    const jobs = await prisma.job.findMany({
      orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
      include: { company: true, location: true, detail: true },
    })

    return jobs.map((job) => this.convertPrismaJobToIJob(job))
  }

  async findJobsWithoutDetail(provider: EProvider, count?: number): Promise<IJob[]> {
    const jobs = await prisma.job.findMany({
      where: {
        detail: {
          is: null,
        },
        provider: provider,
      },
      take: count,
      orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
      include: {
        company: true,
        location: true,
        detail: false,
      },
    })

    return jobs.map((job) => this.convertPrismaJobToIJob(job))
  }

  async findPaginated(page: number, limit: number, filter?: IJobFilter): Promise<IJob[]> {
    const offset = (page - 1) * limit
    const jobs = await prisma.job.findMany({
      where: this.toWhereInput(filter),
      skip: offset,
      take: limit,
      orderBy: [{ postedAt: 'desc' }, { id: 'desc' }],
      include: {
        company: true,
        location: true,
        detail: true,
      },
    })

    return jobs.map((job) => this.convertPrismaJobToIJob(job))
  }

  async expireOlderThan(cutoff: Date): Promise<number> {
    const result = await prisma.job.updateMany({
      where: {
        status: EPrismaJobStatus.ACTIVE,
        OR: [{ postedAt: { lt: cutoff } }, { postedAt: null, createdAt: { lt: cutoff } }],
      },
      data: {
        status: EPrismaJobStatus.EXPIRED,
      },
    })

    return result.count
  }

  async updateVerification(id: string, update: IJobVerificationUpdate): Promise<void> {
    await prisma.job.update({
      where: { id },
      data: {
        status: jobStatusToPrismaMap[update.status],
      },
    })
  }

  async exists(url: string): Promise<boolean> {
    const job = await prisma.job.findUnique({
      where: { url },
      select: { id: true },
    })
    return !!job
  }

  async count(filter?: IJobFilter): Promise<number> {
    return prisma.job.count({
      where: this.toWhereInput(filter),
    })
  }

  private toWhereInput(filter?: IJobFilter): Prisma.JobWhereInput {
    return {
      ...(filter?.contractType && { contractType: filter.contractType }),
      ...(filter?.provider && { provider: filter.provider }),
      status: EPrismaJobStatus.ACTIVE,
    }
  }
}
