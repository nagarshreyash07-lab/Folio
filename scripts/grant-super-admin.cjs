// One-time operator bootstrap: node scripts/grant-super-admin.cjs you@example.com
// The account must already be registered and email-verified.
const { PrismaClient } = require('@prisma/client');
const { createHash } = require('node:crypto');
const prisma = new PrismaClient();

async function main() {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email) throw new Error('Usage: node scripts/grant-super-admin.cjs <verified account email>');
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.status !== 'ACTIVE' || !user.emailVerifiedAt) throw new Error('No active, verified account has that email.');
  const role = await prisma.role.findUnique({ where: { name: 'SUPER_ADMINISTRATOR' } });
  if (!role) throw new Error('Run the role seed first.');
  await prisma.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: role.id } }, create: { userId: user.id, roleId: role.id }, update: {} });
  const previous = await prisma.auditLog.findFirst({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { entryHash: true } });
  const event = { actorUserId: user.id, action: 'SUPER_ADMIN_BOOTSTRAPPED', resourceType: 'User', resourceId: user.id, metadata: { via: 'operator-cli' } };
  const entryHash = createHash('sha256').update(`${previous?.entryHash ?? ''}\n${JSON.stringify({ ...event, at: new Date().toISOString() })}`).digest('hex');
  await prisma.auditLog.create({ data: { ...event, previousHash: previous?.entryHash ?? null, entryHash } });
  process.stdout.write('SUPER_ADMINISTRATOR granted.\n');
}

main().catch((e) => { process.stderr.write(`${e.message}\n`); process.exitCode = 1; }).finally(() => prisma.$disconnect());
