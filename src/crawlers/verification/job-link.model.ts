import type { EJobStatus, EProvider } from '../../types'

export interface IJobLinkCheck {
  status?: EJobStatus
  checkedAt: Date
}

export interface IJobLinkChecker {
  supports(provider: EProvider): boolean
  check(url: string): Promise<IJobLinkCheck>
}
