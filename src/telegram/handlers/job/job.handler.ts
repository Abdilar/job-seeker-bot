import type { Bot } from 'grammy'
import type { IJobHandler } from './job.model'
import type { IJobService, IJobVerificationService } from '../../../services'
import type { IJob } from '../../../types'
import { JobFormatter } from '../../formatters'
import type { TelegramContextType } from '../../telegram.model'
import { JobDetailsKeyboard } from '../../keyboards'
import type { IJobRenderer } from '../../renders'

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
    await this.showDetails(context, job, page)

    // Verify after showing the detail so a slow source cannot block the update loop.
    // shortcut: a late status change can overwrite the list if the user already navigated back; add per-message tracking if that becomes common.
    void this.verificationService
      .verify(job)
      .then((verifiedJob) => {
        if (verifiedJob.status === job.status) {
          return
        }

        return this.showDetails(context, verifiedJob, page)
      })
      .catch((error) => {
        // eslint-disable-next-line no-console
        console.error('Job verification failed:', error)
      })
  }

  private async showDetails(context: TelegramContextType, job: IJob, page: number): Promise<void> {
    const message = this.jobFormatter.formatDetail(job)
    const keyboard = this.detailsKeyboard.create(job.url, page)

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
