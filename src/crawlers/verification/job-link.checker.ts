import { EJobStatus, EProvider } from '../../types'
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

    const result = {
      status: response.status,
      finalUrl: response.url,
    }

    await response.body?.cancel()

    return result
  } finally {
    clearTimeout(timeout)
  }
}

const normalizeHostname = (hostname: string): string => hostname.replace(/^www\./, '')
const normalizePathname = (pathname: string): string => pathname.replace(/\/$/, '')

const isRedirectedAway = (originalUrl: string, finalUrl: string): boolean => {
  const original = new URL(originalUrl)
  const final = new URL(finalUrl)

  if (normalizeHostname(original.hostname) !== normalizeHostname(final.hostname)) {
    return true
  }

  const originalPath = normalizePathname(original.pathname)
  const finalPath = normalizePathname(final.pathname)

  // Same path or a slug below it is the same job; any other path means the job is gone.
  return finalPath !== originalPath && !finalPath.startsWith(`${originalPath}/`)
}

export class JobLinkChecker implements IJobLinkChecker {
  supports(provider: EProvider): boolean {
    // Only these providers return 404/redirects for missing jobs; IranTalent returns 200.
    return provider === EProvider.JOB_IN_JA || provider === EProvider.JOB_VISION
  }

  async check(url: string): Promise<IJobLinkCheck> {
    const checkedAt = new Date()

    try {
      const page = await fetchPage(url)

      if (page.status === 404 || page.status === 410) {
        return { status: EJobStatus.REMOVED, checkedAt }
      }

      if (page.status !== 200) {
        return { checkedAt }
      }

      if (isRedirectedAway(url, page.finalUrl)) {
        return { status: EJobStatus.REMOVED, checkedAt }
      }

      return { checkedAt }
    } catch {
      return { checkedAt }
    }
  }
}
