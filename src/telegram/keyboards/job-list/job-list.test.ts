import { describe, expect, it } from 'vitest'

import type { IJob } from '../../../types'
import { PAGINATION_LIMIT } from '../../constants'
import { JobListKeyboard } from './job-list.keyboard'

const createJobs = (count: number): IJob[] =>
  Array.from(
    { length: count },
    (_, index) =>
      ({
        id: `job-${index + 1}`,
      }) as IJob,
  )

describe('JobListKeyboard', () => {
  const keyboard = new JobListKeyboard()

  it('should create buttons with correct callback data', () => {
    const result = keyboard.create(createJobs(2), 1)

    expect(result.inline_keyboard).toEqual([
      [
        { text: '1', callback_data: 'jobs:job-1:1' },
        { text: '2', callback_data: 'jobs:job-2:1' },
      ],
    ])
  })

  it('should calculate button indexes based on the page', () => {
    const result = keyboard.create(createJobs(2), 2)

    expect(result.inline_keyboard).toEqual([
      [
        {
          text: `${PAGINATION_LIMIT + 1}`,
          callback_data: 'jobs:job-1:2',
        },
        {
          text: `${PAGINATION_LIMIT + 2}`,
          callback_data: 'jobs:job-2:2',
        },
      ],
    ])
  })

  it('should create a new row after every five buttons', () => {
    const result = keyboard.create(createJobs(7), 1)

    expect(result.inline_keyboard.map((row) => row.length)).toEqual([5, 2])
  })

  it('should not create buttons when the job list is empty', () => {
    const result = keyboard.create([], 1)

    expect(result.inline_keyboard.flat()).toHaveLength(0)
  })
})
