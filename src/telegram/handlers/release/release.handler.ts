import { Bot } from 'grammy'
import { APP_VERSION } from '../../../constants'
import type { IReleaseService } from '../../../services'
import { TelegramContextType } from '../../telegram.model'
import type { IReleaseHandler } from './release.model'

export class ReleaseHandler implements IReleaseHandler {
  constructor(private readonly releaseService: IReleaseService) {}

  register(bot: Bot<TelegramContextType>) {
    bot.command('release', (context) => this.handle(context))
  }

  private async handle(context: TelegramContextType): Promise<void> {
    const changelog = this.releaseService.getChangelog()

    await context.reply(
      `تغییراتی که در ورژن ${APP_VERSION} افزوده شده عبارتند از:\n\n${
        changelog || 'تغییراتی برای این ورژن ثبت نشده است.'
      }`,
    )
  }
}
