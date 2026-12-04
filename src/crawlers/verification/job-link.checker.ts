import { EJobStatus, EProvider, type IJob } from '../../types'
import type { IJobLinkCheck, IJobLinkChecker } from './job-link.model'

const CHECK_TIMEOUT_MS = 10_000
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

interface IFetchedPage {
  status: number
  finalUrl: string
}

const normalizeUrl = (url: string): string => {
  const parsed = new URL(url)
  parsed.hash = ''
  parsed.search = ''

  return parsed.toString()
}

const fetchPage = async (url: string): Promise<IFetchedPage> => {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS)

  try {
    const response = await fetch(normalizeUrl(url), {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        'Accept-Language': 'fa-IR,fa;q=0.9,en;q=0.8',
        Accept: 'text/html,application/xhtml+xml',
      },
    })

    return {
      status: response.status,
      finalUrl: response.url,
    }
  } finally {
    clearTimeout(timeout)
  }
}

const isRedirectedAway = (originalUrl: string, finalUrl: string): boolean => {
  const original = new URL(originalUrl)
  const final = new URL(finalUrl)

  if (original.hostname !== final.hostname) {
    return true
  }

  return final.pathname === '/' || final.pathname === '/jobs' || final.pathname === '/jobs/'
}

export class JobLinkChecker implements IJobLinkChecker {
  supports(provider: EProvider): boolean {
    return provider === EProvider.JOB_IN_JA || provider === EProvider.JOB_VISION
  }

  async check(job: Pick<IJob, 'url' | 'provider'>): Promise<IJobLinkCheck> {
    const checkedAt = new Date()

    try {
      const page = await fetchPage(job.url)

      if (page.status === 404 || page.status === 410) {
        return { status: EJobStatus.REMOVED, reason: `http-${page.status}`, checkedAt }
      }

      if (page.status === 403 || page.status === 429 || page.status >= 500 || page.status !== 200) {
        return { reason: `http-${page.status}`, checkedAt }
      }

      if (isRedirectedAway(job.url, page.finalUrl)) {
        return { status: EJobStatus.REMOVED, reason: 'redirect', checkedAt }
      }

      return { reason: 'no-status-signal', checkedAt }
    } catch (error) {
      return {
        reason: error instanceof Error && error.name === 'AbortError' ? 'timeout' : 'network-error',
        checkedAt,
      }
    }
  }
}
