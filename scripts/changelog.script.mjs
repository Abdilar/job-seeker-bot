import { readFile, writeFile } from 'node:fs/promises'

const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'))
const commitSha = event.workflow_run?.head_sha

if (!commitSha) {
  throw new Error('Missing workflow_run.head_sha in the GitHub event')
}

// NOTE: The release workflow runs on workflow_run, so the PR body is loaded from the merged commit.
const apiUrl = process.env.GITHUB_API_URL ?? 'https://api.github.com'
const response = await fetch(
  `${apiUrl}/repos/${process.env.GITHUB_REPOSITORY}/commits/${commitSha}/pulls`,
  {
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'job-seeker-bot',
    },
  },
)

if (!response.ok) {
  throw new Error(`Failed to fetch pull requests for ${commitSha}: ${response.status}`)
}

const pulls = await response.json()
const description = pulls[0]?.body?.trim() ?? ''

await writeFile('changelog.md', description)
