import { Bot } from 'grammy'
import { APP_VERSION } from '../../../constants'
import { IStartHandler } from './start.model'
import { TelegramContextType } from '../../telegram.model'

export class StartHandler implements IStartHandler {
  register(bot: Bot<TelegramContextType>) {
    bot.command('start', (context) => this.handle(context))
  }

  private async handle(context: TelegramContextType): Promise<void> {
    await context.reply(
      `به ربات جستجوی کار خوش آمدید! 👋\n` +
        `شما از ورژن ${APP_VERSION} استفاده می‌کنید. برای مشاهده تغییرات این ورژن از دستور /release استفاده کنید\n\n` +
        'برای دیدن آخرین شغل‌ها از دستور /jobs استفاده کنید.',
    )
  }
}
