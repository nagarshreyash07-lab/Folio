// Local test data: one admin, one author, two readers. Never runs in production.
const { createRequire } = require('node:module');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');

if (process.env.NODE_ENV === 'production') { process.stderr.write('seed-dev is for local development only.\n'); process.exit(1); }
const apiRequire = createRequire(path.join(__dirname, '..', 'apps', 'api', 'package.json'));
const argon2 = apiRequire('argon2');
const prisma = new PrismaClient();
const password = process.env.SEED_PASSWORD || randomBytes(12).toString('base64url');

const accounts = [
  ['admin@folio.local', 'Folio Admin', ['READER', 'SUPER_ADMINISTRATOR']],
  ['author@folio.local', 'Test Author', ['READER', 'AUTHOR']],
  ['reader1@folio.local', 'Reader One', ['READER']],
  ['reader2@folio.local', 'Reader Two', ['READER']],
];

async function main() {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  for (const [email, displayName, roles] of accounts) {
    const existing = await prisma.user.findUnique({ where: { email } });
    const user = existing ?? await prisma.user.create({ data: { email, passwordHash, status: 'ACTIVE', emailVerifiedAt: new Date(), termsAcceptedAt: new Date(), profile: { create: { displayName } } } });
    for (const name of roles) {
      const role = await prisma.role.upsert({ where: { name }, create: { name }, update: {} });
      await prisma.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: role.id } }, create: { userId: user.id, roleId: role.id }, update: {} });
    }
    process.stdout.write(existing ? `${email}: already there, password unchanged\n` : `${email}: created, password ${password}\n`);
  }
}
main().catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }).finally(() => prisma.$disconnect());
