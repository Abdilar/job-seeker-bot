import type { ICompany } from './company.model'
import type { EContractType } from './contract.model'
import type { ILocation } from './location.model'
import type { EJobStatus } from './job-status.model'
import type { EProvider } from './provider.model'

interface IBaseJob {
  title: string
  url: string
  contractType: EContractType
  postedAt?: Date
  provider: EProvider
}

export interface ICrawledJob extends IBaseJob {
  company: ICompany
  location: ILocation
  detail?: ICrawledJobDetail
}

export interface IJob extends ICrawledJob {
  id: string
  createdAt: Date
  updatedAt: Date
  detail?: IJobDetail
  status: EJobStatus
}

export interface IJobFilter {
  contractType?: EContractType
  provider?: EProvider
}

export interface ICrawledJobDetail {
  description?: string
  descriptionCompany?: string
  category?: string
  salary?: ISalary
  gender?: EGender
  responsibilities?: string[]
  requirements?: string[]
  preferredQualifications?: string[]
  benefits?: string[]
  skills?: string[]
  experience?: IJobExperience
  education?: EEducationLevel
  workMode?: EWorkMode
  visaSponsorship?: EVisaSponsorship
  applicationUrl: string
}

export interface IJobDetail extends ICrawledJobDetail {
  id: string
  responsibilities: string[]
  requirements: string[]
  preferredQualifications: string[]
  benefits: string[]
  skills: string[]
}

export interface IJobExperience {
  raw?: string
  minYears?: number
  maxYears?: number
}

export enum EWorkMode {
  ONSITE = 'ONSITE',
  REMOTE = 'REMOTE',
  HYBRID = 'HYBRID',
}

export enum EVisaSponsorship {
  AVAILABLE = 'AVAILABLE',
  NOT_AVAILABLE = 'NOT_AVAILABLE',
}

export enum EEducationLevel {
  HIGH_SCHOOL = 'HIGH_SCHOOL',
  ASSOCIATE = 'ASSOCIATE',
  BACHELOR = 'BACHELOR',
  MASTER = 'MASTER',
  PHD = 'PHD',
}

export enum EGender {
  MAN = 'MAN',
  WOMAN = 'WOMAN',
}

export interface ISalary {
  raw: string
  min?: string
  max?: string
}
