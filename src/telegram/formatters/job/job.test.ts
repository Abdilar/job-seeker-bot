import { describe, expect, it, vi } from 'vitest'

import { EContractType, EJobStatus, EProvider, type IJob } from '../../../types'
import { CONTRACT_TYPE_MAP, JOB_STATUS_MAP, PAGINATION_LIMIT, PROVIDER_MAP } from '../../constants'
import { JobFormatter } from './job.formatter'

vi.mock('../../../utilities', () => ({
  toJalali: vi.fn(() => '۱۴۰۵/۰۹/۱۷'),
}))

const job: IJob = {
  id: 'job-1',
  title: 'Frontend Developer',
  url: 'https://example.com/job/1',
  provider: EProvider.JOB_VISION,
  contractType: EContractType.FULL_TIME,
  status: EJobStatus.ACTIVE,
  postedAt: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
  company: { fullName: 'Example Company' },
  location: { country: 'Iran', province: 'Tehran' },
  detail: {
    id: 'detail-1',
    applicationUrl: 'https://example.com/job/1',
    description: 'Job description',
    responsibilities: ['Develop applications'],
    requirements: ['TypeScript'],
    preferredQualifications: [],
    skills: ['React', 'JavaScript'],
    benefits: [],
  },
}

describe('JobFormatter', () => {
  const formatter = new JobFormatter()

  it('should format the job list correctly', () => {
    const result = formatter.formatList([job], 1, 3)

    expect(result).toContain('<b>1. Frontend Developer</b>')
    expect(result).toContain(job.company.fullName)
    expect(result).toContain(CONTRACT_TYPE_MAP[job.contractType])
    expect(result).toContain(PROVIDER_MAP[job.provider])
    expect(result).toContain('۱۴۰۵/۰۹/۱۷')
    expect(result).toContain('صفحه 1 از 3')
  })

  it('should calculate job indexes based on the current page', () => {
    const result = formatter.formatList([job, job], 2, 3)

    expect(result).toContain(`<b>${PAGINATION_LIMIT + 1}. ${job.title}</b>`)

    expect(result).toContain(`<b>${PAGINATION_LIMIT + 2}. ${job.title}</b>`)
  })

  it('should format an empty job list', () => {
    const result = formatter.formatList([], 1, 0)

    expect(result.trim()).toBe('صفحه 1 از 0')
  })

  it('should format job details and list attributes', () => {
    const result = formatter.formatDetail(job)

    expect(result).toContain(`<b>${job.title}</b>`)
    expect(result).toContain('Job description')
    expect(result).toContain('مسئولیت‌ها\n- Develop applications')
    expect(result).toContain('نیازمندی‌ها\n- TypeScript')
    expect(result).toContain('مهارت‌ها\n- React\n- JavaScript')
    expect(result).toContain('📍 موقعیت: <b>Iran, Tehran</b>')
  })

  it('should omit empty optional attributes', () => {
    const result = formatter.formatDetail(job)

    expect(result).not.toContain('شرایط احراز')
    expect(result).not.toContain('مزایا')
    expect(result).not.toContain('💼 شیوه کار')
    expect(result).not.toContain('📈 سابقه')
    expect(result).toContain('📚 تحصیلات: <b>مهم نیست</b>')
    expect(result).toContain('👨🏻‍💼 جنسیت: <b>مهم نیست</b>')
  })

  it('should display the expired job status', () => {
    const result = formatter.formatDetail({
      ...job,
      status: EJobStatus.EXPIRED,
    })

    expect(result).toContain(`📣 توجه: <b>${JOB_STATUS_MAP[EJobStatus.EXPIRED]}</b>`)
  })

  it('should format a job without details', () => {
    const result = formatter.formatDetail({
      ...job,
      detail: undefined,
    })

    expect(result).toContain(`<b>${job.title}</b>`)
    expect(result).not.toContain('مسئولیت‌ها')
    expect(result).not.toContain('نیازمندی‌ها')
    expect(result).not.toContain('مهارت‌ها')
  })
})
