import { beforeEach, describe, expect, it, vi } from 'vitest'
import { APP_VERSION } from '../../../constants'
import type { IReleaseService } from '../../../services'
import type { TelegramContextType } from '../../telegram.model'
import { ReleaseHandler } from './release.handler'

type Handler = (context: TelegramContextType) => Promise<void> | void

describe('ReleaseHandler', () => {
  const commandMock = vi.fn<(command: string, handler: Handler) => void>()

  const bot = {
    command: commandMock,
  }

  const getChangelogMock = vi.fn<IReleaseService['getChangelog']>()
  const releaseService = {
    getChangelog: getChangelogMock,
  } as IReleaseService

  const createContext = () => {
    const replyMock = vi.fn()

    const context = {
      reply: replyMock,
    } as unknown as TelegramContextType

    return {
      context,
      replyMock,
    }
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('registers release command', () => {
    const handler = new ReleaseHandler(releaseService)

    handler.register(bot as never)

    expect(commandMock).toHaveBeenCalledOnce()
    expect(commandMock).toHaveBeenCalledWith('release', expect.any(Function))
  })

  it('replies with the changelog', async () => {
    getChangelogMock.mockReturnValue('- added release command')

    const handler = new ReleaseHandler(releaseService)

    handler.register(bot as never)

    const releaseHandler = commandMock.mock.calls[0][1]
    const { context, replyMock } = createContext()

    await releaseHandler(context)

    expect(replyMock).toHaveBeenCalledOnce()
    expect(replyMock).toHaveBeenCalledWith(
      `تغییراتی که در ورژن ${APP_VERSION} افزوده شده عبارتند از:\n\n- added release command`,
    )
  })

  it('replies with a fallback when the changelog is empty', async () => {
    getChangelogMock.mockReturnValue('')

    const handler = new ReleaseHandler(releaseService)

    handler.register(bot as never)

    const releaseHandler = commandMock.mock.calls[0][1]
    const { context, replyMock } = createContext()

    await releaseHandler(context)

    expect(replyMock).toHaveBeenCalledWith(
      `تغییراتی که در ورژن ${APP_VERSION} افزوده شده عبارتند از:\n\nتغییراتی برای این ورژن ثبت نشده است.`,
    )
  })
})
