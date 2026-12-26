import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PaymentsService } from './payments.service';

const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  const payments = app.get(PaymentsService);
  let stopping = false;
  process.once('SIGINT', () => { stopping = true; });
  process.once('SIGTERM', () => { stopping = true; });
  let nextCoinSweep = 0;
  try {
    while (!stopping) {
      try {
        if (Date.now() >= nextCoinSweep) {
          nextCoinSweep = Date.now() + 5 * 60 * 1000;
          await payments.releaseStaleCoins();
        }
        const processed = await payments.processNextWebhookEvent();
        if (!processed) await sleep(1000);
      } catch (error) {
        process.stderr.write(`FOLIO payments worker loop error: ${(error as Error).message}
`);
        await sleep(3000);
      }
    }
  } finally {
    await app.close();
  }
}

void bootstrap().catch((error) => {
  process.stderr.write(`FOLIO payments worker failed to start: ${(error as Error).message}
`);
  process.exitCode = 1;
});
