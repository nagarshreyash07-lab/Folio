// One command for local development: pnpm start:local
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

if (!existsSync('.env')) {
  writeFileSync('.env', readFileSync('.env.example', 'utf8').replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${randomBytes(32).toString('hex')}`));
  console.log('Created .env from .env.example.');
}
for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].trim().replace(/^"(.*)"$/, '$1');
}
if (process.env.NODE_ENV === 'production') throw new Error('start:local is for development only.');

function run(command, hint) {
  console.log(`\n> ${command}`);
  if (spawnSync(command, { shell: true, stdio: 'inherit' }).status !== 0) {
    console.error(`\nFailed: ${command}${hint ? `\n${hint}` : ''}`);
    process.exit(1);
  }
}

run('docker compose up -d', 'Is Docker Desktop running?');
run('pnpm install');
run('pnpm db:generate');
run('pnpm db:deploy', 'If your database already has tables (made with "prisma db push"), see "Existing database" in docs/LOCAL_SETUP.md.');
run('pnpm db:seed');

// Create the two private buckets; retry while MinIO starts.
const { S3Client, CreateBucketCommand } = createRequire(new URL('../apps/api/package.json', import.meta.url))('@aws-sdk/client-s3');
const s3 = new S3Client({ endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION, forcePathStyle: true, credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY } });
for (const Bucket of [process.env.S3_BUCKET_ORIGINALS, process.env.S3_BUCKET_READER]) {
  for (let attempt = 1; ; attempt++) {
    try { await s3.send(new CreateBucketCommand({ Bucket })); break; }
    catch (error) {
      if (['BucketAlreadyOwnedByYou', 'BucketAlreadyExists'].includes(error.name)) break;
      if (attempt === 15) { console.error(`Could not create bucket ${Bucket}: ${error.message}`); process.exit(1); }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

run('pnpm build');
if (spawnSync(`${process.env.PDFTOPPM_BIN || 'pdftoppm'} -v`, { shell: true }).status !== 0) console.warn('\nWarning: Poppler was not found, so PDF books cannot be prepared for reading. See docs/LOCAL_SETUP.md.');
console.log('\nStarting the site and workers. Virus scanning can take a few minutes to be ready on first run. Ctrl+C stops.');
for (const name of ['dev', 'reader:worker', 'payments:worker', 'notifications:worker']) {
  spawn(`pnpm ${name}`, { shell: true, stdio: 'inherit' });
}
