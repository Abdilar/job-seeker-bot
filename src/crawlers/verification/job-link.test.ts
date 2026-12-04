import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EJobStatus, EProvider } from '../../types'
import { JobLinkChecker } from './job-link.checker'

const url = 'https://jobinja.ir/companies/example/jobs/abc/example'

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

    const result = await checker.check(url)

    expect(result.status).toBeUndefined()
  })

  it('returns removed for 404, 410, and redirects', async () => {
    fetchMock.mockResolvedValueOnce(response(404))
    const notFound = await checker.check(url)

    fetchMock.mockResolvedValueOnce(response(410))
    const gone = await checker.check(url)

    fetchMock.mockResolvedValueOnce(response(200, 'https://jobinja.ir/'))
    const redirected = await checker.check(url)

    expect(notFound.status).toBe(EJobStatus.REMOVED)
    expect(gone.status).toBe(EJobStatus.REMOVED)
    expect(redirected.status).toBe(EJobStatus.REMOVED)
  })

  it('returns removed when redirected to a listing page', async () => {
    fetchMock.mockResolvedValueOnce(response(200, 'https://jobinja.ir/companies/example/jobs'))

    const result = await checker.check(url)

    expect(result.status).toBe(EJobStatus.REMOVED)
  })

  it('keeps a job when the redirect only appends a slug', async () => {
    fetchMock.mockResolvedValueOnce(response(200, `${url}/slug`))

    const result = await checker.check(url)

    expect(result.status).toBeUndefined()
  })

  it('returns removed when redirected to a different job with a shared prefix', async () => {
    fetchMock.mockResolvedValueOnce(response(200, `${url}4`))

    const result = await checker.check(url)

    expect(result.status).toBe(EJobStatus.REMOVED)
  })

  it('ignores a www host change', async () => {
    fetchMock.mockResolvedValueOnce(
      response(200, 'https://www.jobinja.ir/companies/example/jobs/abc/example'),
    )

    const result = await checker.check(url)

    expect(result.status).toBeUndefined()
  })

  it('returns no status for transient errors', async () => {
    fetchMock.mockResolvedValueOnce(response(403))
    const forbidden = await checker.check(url)

    expect(forbidden.status).toBeUndefined()
  })
})
