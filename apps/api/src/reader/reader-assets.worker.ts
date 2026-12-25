import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { ReaderAssetProcessorService } from './reader-asset-processor.service';

const sleep = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  const processor = app.get(ReaderAssetProcessorService);
  let stopping = false;
  process.once('SIGINT', () => { stopping = true; });
  process.once('SIGTERM', () => { stopping = true; });
  try {
    while (!stopping) {
      try {
        const processed = await processor.processNextJob();
        if (!processed) await sleep(2000);
      } catch (error) {
        process.stderr.write(`FOLIO reader worker loop error: ${(error as Error).message}\n`);
        await sleep(5000);
      }
    }
  } finally {
    await app.close();
  }
}

void bootstrap().catch((error) => {
  process.stderr.write(`FOLIO reader worker failed to start: ${(error as Error).message}\n`);
  process.exitCode = 1;
});
