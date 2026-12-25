const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const roles = [
  ['READER', 'Default role for reading and maintaining a personal library.'],
  ['AUTHOR', 'Self-service role for managing owned publications.'],
  ['PUBLISHER', 'Verified publisher workspace role; must be granted by an administrator.'],
  ['REVIEWER', 'Human rights and publication reviewer; must be granted by an administrator.'],
  ['MODERATOR', 'Community moderation role; must be granted by an administrator.'],
  ['ADMINISTRATOR', 'Platform operations administrator; must be granted by a super administrator.'],
  ['SUPER_ADMINISTRATOR', 'Highest platform administration role; bootstrap manually and protect carefully.'],
];

async function main() {
  for (const [name, description] of roles) {
    await prisma.role.upsert({ where: { name }, create: { name, description }, update: { description } });
  }
  process.stdout.write(`Ensured ${roles.length} FOLIO system roles exist. No users were granted privileged roles.\n`);
}

main().catch((error) => {
  process.stderr.write(`Role seeding failed: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
