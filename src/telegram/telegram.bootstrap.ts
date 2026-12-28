import { Bot, session } from 'grammy'
import type { ITelegramBot, ITelegramSession, TelegramContextType } from './telegram.model'
import { JobHandler, JobFilterHandler, ReleaseHandler, StartHandler } from './handlers'
import type { IJobService, IJobVerificationService } from '../services'
import { ReleaseService } from '../services'
import type { IJobRenderer } from './renders'
import { JobRenderer } from './renders'

export class TelegramBot implements ITelegramBot {
  private readonly bot: Bot<TelegramContextType>

  constructor(
    token: string,
    private readonly jobService: IJobService,
    private readonly verificationService: IJobVerificationService,
  ) {
    this.bot = new Bot<TelegramContextType>(token)
    this.bot.use(
      session({
        initial: (): ITelegramSession => ({
          jobFilter: {},
        }),
      }),
    )

    this.registerHandlers()
  }

  private registerHandlers(): void {
    const jobRenderer: IJobRenderer = new JobRenderer(this.jobService)
    new StartHandler().register(this.bot)
    new ReleaseHandler(new ReleaseService()).register(this.bot)

    new JobHandler(this.jobService, jobRenderer, this.verificationService).register(this.bot)
    new JobFilterHandler(jobRenderer).register(this.bot)
  }

  async start(): Promise<void> {
    await this.bot.start({
      onStart: (botInfo) => {
        // eslint-disable-next-line no-console
        console.log(`Telegram bot @${botInfo.username} started successfully!`)
      },
    })
  }
}
