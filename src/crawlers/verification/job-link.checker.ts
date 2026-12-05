import { EJobStatus, EProvider } from '../../types'
import type { IJobLinkCheck, IJobLinkChecker } from './job-link.model'

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const normalizeUrl = (url: string): string => {
  const parsed = new URL(url)
  parsed.hash = ''
  parsed.search = ''

  return parsed.toString()
}

const fetchPage = async (url: string): Promise<number> => {
  const response = await fetch(normalizeUrl(url), {
    redirect: 'follow',
    headers: {
      'User-Agent': USER_AGENT,
      'Accept-Language': 'fa-IR,fa;q=0.9,en;q=0.8',
      Accept: 'text/html,application/xhtml+xml',
    },
  })

  const { status } = response

  await response.body?.cancel()

  return status
}

export class JobLinkChecker implements IJobLinkChecker {
  supports(provider: EProvider): boolean {
    // NOTE: Only these providers return 404 for missing jobs; IranTalent returns 200.
    return provider === EProvider.JOB_IN_JA || provider === EProvider.JOB_VISION
  }

  async check(url: string): Promise<IJobLinkCheck> {
    try {
      const status = await fetchPage(url)

      if (status === 404) {
        return { status: EJobStatus.REMOVED }
      }

      return {}
    } catch {
      return {}
    }
  }
}
