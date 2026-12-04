import { Bot } from 'grammy'
import { IJobHandler } from './job.model'
import type { IJobService, IJobVerificationService } from '../../../services'
import { JobFormatter } from '../../formatters'
import { TelegramContextType } from '../../telegram.model'
import { JobDetailsKeyboard } from '../../keyboards'
import { IJobRenderer } from '../../renders'

export class JobHandler implements IJobHandler {
  private readonly detailsKeyboard = new JobDetailsKeyboard()
  private readonly jobFormatter = new JobFormatter()

  constructor(
    private readonly jobService: IJobService,
    private readonly jobRenderer: IJobRenderer,
    private readonly verificationService: IJobVerificationService,
  ) {}

  register(bot: Bot<TelegramContextType>): void {
    bot.command('jobs', (context) => this.jobRenderer.render(context))

    bot.callbackQuery(/^jobs:([^:]+):(\d+)$/, (context) => this.handleDetails(context))

    bot.callbackQuery(/^jobs:(\d+)$/, (context) => this.showJobs(context))
  }

  private async handleDetails(context: TelegramContextType): Promise<void> {
    const jobId = context.match?.[1]
    const page = Number(context.match?.[2])

    if (!jobId) {
      return
    }

    const job = await this.jobService.getJob(jobId)

    if (!job) {
      await context.answerCallbackQuery({
        text: 'این موقعیت شغلی پیدا نشد.',
      })
      return
    }

    await context.answerCallbackQuery()

    const verifiedJob = await this.verificationService.verify(job).catch((error) => {
      // eslint-disable-next-line no-console
      console.error('Job verification failed:', error)

      return job
    })

    const message = this.jobFormatter.formatDetail(verifiedJob)
    const keyboard = this.detailsKeyboard.create(verifiedJob.url, page)

    await context.editMessageText(message, {
      parse_mode: 'HTML',
      reply_markup: keyboard,
      link_preview_options: {
        is_disabled: true,
      },
    })
  }

  private async showJobs(context: TelegramContextType): Promise<void> {
    const page = Number(context.match?.[1])
    await context.answerCallbackQuery()
    await this.jobRenderer.render(context, page, true)
  }
}
