import { Bot } from 'grammy'
import { TelegramContextType } from '../../telegram.model'

export interface IReleaseHandler {
  register(bot: Bot<TelegramContextType>): void
}
