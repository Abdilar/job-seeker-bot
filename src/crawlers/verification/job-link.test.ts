import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EJobStatus, EProvider } from '../../types'
import { JobLinkChecker } from './job-link.checker'

const url = 'https://jobinja.ir/companies/example/jobs/abc/example'
const target = { url, provider: EProvider.JOB_IN_JA }

const response = (status = 200, finalUrl = url) => ({
  status,
  url: finalUrl,
})

describe('JobLinkChecker', () => {
  const checker = new JobLinkChecker()
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('supports Jobinja and JobVision only', () => {
    expect(checker.supports(EProvider.JOB_IN_JA)).toBe(true)
    expect(checker.supports(EProvider.JOB_VISION)).toBe(true)
    expect(checker.supports(EProvider.LINKED_IN)).toBe(false)
  })

  it('returns no status for a healthy response', async () => {
    fetchMock.mockResolvedValue(response())

    const result = await checker.check(target)

    expect(result.status).toBeUndefined()
    expect(result.reason).toBe('no-status-signal')
  })

  it('returns removed for 404, 410, and redirects', async () => {
    fetchMock.mockResolvedValueOnce(response(404))
    const notFound = await checker.check(target)

    fetchMock.mockResolvedValueOnce(response(410))
    const gone = await checker.check(target)

    fetchMock.mockResolvedValueOnce(response(200, 'https://jobinja.ir/'))
    const redirected = await checker.check(target)

    expect(notFound.status).toBe(EJobStatus.REMOVED)
    expect(gone.status).toBe(EJobStatus.REMOVED)
    expect(redirected.status).toBe(EJobStatus.REMOVED)
  })

  it('returns no status for transient errors', async () => {
    fetchMock.mockResolvedValueOnce(response(403))
    const forbidden = await checker.check(target)

    expect(forbidden.status).toBeUndefined()
    expect(forbidden.reason).toBe('http-403')
  })
})
