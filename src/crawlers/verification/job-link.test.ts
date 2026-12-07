import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EJobStatus, EProvider } from '../../types'
import { JobLinkChecker } from './job-link.checker'

const url = 'https://jobinja.ir/companies/example/jobs/abc/example'

const response = (status = 200) => ({ status })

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

  it('returns removed for 404', async () => {
    fetchMock.mockResolvedValueOnce(response(404))

    const result = await checker.check(url)

    expect(result.status).toBe(EJobStatus.REMOVED)
  })

  it('returns no status for other responses', async () => {
    fetchMock.mockResolvedValueOnce(response(200))
    const ok = await checker.check(url)

    fetchMock.mockResolvedValueOnce(response(410))
    const gone = await checker.check(url)

    fetchMock.mockResolvedValueOnce(response(403))
    const forbidden = await checker.check(url)

    expect(ok.status).toBeUndefined()
    expect(gone.status).toBeUndefined()
    expect(forbidden.status).toBeUndefined()
  })

  it('returns no status when the request fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network'))

    const result = await checker.check(url)

    expect(result.status).toBeUndefined()
  })
})
