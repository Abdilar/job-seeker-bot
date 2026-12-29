import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { IReleaseService } from './release.model'

export class ReleaseService implements IReleaseService {
  getChangelog(): string {
    try {
      return readFileSync(join(process.cwd(), 'changelog.md'), 'utf8').trim()
    } catch {
      return ''
    }
  }
}
