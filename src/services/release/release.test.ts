import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ReleaseService } from './release.service'

vi.mock('node:fs', () => ({
  readFileSync: vi.fn(),
}))

describe('ReleaseService', () => {
  const service = new ReleaseService()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns the trimmed changelog', () => {
    vi.mocked(readFileSync).mockReturnValue('  changes  \n')

    expect(service.getChangelog()).toBe('changes')
    expect(readFileSync).toHaveBeenCalledWith(join(process.cwd(), 'changelog.md'), 'utf8')
  })

  it('returns an empty string when the changelog cannot be read', () => {
    vi.mocked(readFileSync).mockImplementation(() => {
      throw new Error('ENOENT')
    })

    expect(service.getChangelog()).toBe('')
  })
})
