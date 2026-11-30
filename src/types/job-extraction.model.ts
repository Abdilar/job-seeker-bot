import type {
  EEducationLevel,
  EGender,
  EVisaSponsorship,
  EWorkMode,
  IJobExperience,
  ISalary,
} from './job.model'

export interface IExtractedJob {
  description: string | null
  companyDescription: string | null
  category: string | null
  salary: ISalary | null
  gender: EGender | null
  responsibilities: Array<string>
  skills: Array<string>
  requirements: Array<string>
  preferredQualifications: Array<string>
  benefits: Array<string>
  workMode: EWorkMode | null
  visaSponsorship: EVisaSponsorship | null
  experience: IJobExperience | null
  education: EEducationLevel | null
}
