const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const categories = [
  ['Academic', 'academic'], ['Comics & Graphic Novels', 'comics-graphic-novels'],
  ['Education', 'education'], ['Fiction', 'fiction'], ['History', 'history'],
  ['Literature', 'literature'], ['Non-fiction', 'non-fiction'], ['Poetry', 'poetry'],
  ['Science & Technology', 'science-technology'], ['Self-development', 'self-development'],
];
(async () => {
  for (const [name, slug] of categories) {
    await prisma.category.upsert({ where: { slug }, create: { name, slug }, update: { name, isActive: true } });
  }
  process.stdout.write(`Seeded ${categories.length} FOLIO catalogue categories.\n`);
})().catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }).finally(() => prisma.$disconnect());
