#!/usr/bin/env node
/**
 * Dependency-free Phase 14 readiness audit. This is deliberately a static audit:
 * it never claims that builds, migrations, containers or external services work.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const checks = [];
const add = (name, pass, detail, severity = 'blocker') => checks.push({ name, status: pass ? 'PASS' : severity.toUpperCase(), detail });
const has = (path) => existsSync(join(root, path));

add('Node.js 22 runtime', Number(process.versions.node.split('.')[0]) >= 22, `Detected ${process.version}`);
add('pnpm lockfile', has('pnpm-lock.yaml'), has('pnpm-lock.yaml') ? 'Lockfile is present.' : 'Missing pnpm-lock.yaml; dependency resolution is not reproducible.');
add('Prisma schema', has('prisma/schema.prisma'), 'Expected prisma/schema.prisma.');
add('Prisma migration lock', has('prisma/migrations/migration_lock.toml'), 'Expected Prisma migration provider lock.');
add('Production Compose', has('docker-compose.production.yml'), 'Expected production Compose topology.');
add('API Dockerfile', has('apps/api/Dockerfile'), 'Expected API container build definition.');
add('Web Dockerfile', has('apps/web/Dockerfile'), 'Expected web container build definition.');
add('CI workflow', has('.github/workflows/ci.yml'), 'Expected automated validation workflow.');
add('Production environment template', has('ops/.env.production.example'), 'Expected production environment template.');
add('Acceptance runner', has('scripts/phase14-acceptance.sh'), 'Expected repeatable local acceptance command runner.');
add('Safe baseline generator', has('scripts/create-clean-baseline.sh'), 'Expected guarded Prisma baseline generation and migration-history archival script.');
const apiDockerfile = has('apps/api/Dockerfile') ? readFileSync(join(root, 'apps/api/Dockerfile'), 'utf8') : '';
add('API runtime workspace dependencies', apiDockerfile.includes('/workspace/apps/api/node_modules'), 'API runtime image must include app-level pnpm dependency links.');
add('Protected reader PDF tools', apiDockerfile.includes('poppler-utils'), 'API runtime image must include Poppler for PDF page rendering.');
const installFiles = ['apps/api/Dockerfile', 'apps/web/Dockerfile', '.github/workflows/ci.yml'];
const frozenInstall = installFiles.every((path) => has(path) && readFileSync(join(root, path), 'utf8').includes('pnpm install --frozen-lockfile'));
add('Frozen dependency installs', frozenInstall, frozenInstall ? 'CI and container builds require the committed lockfile.' : 'One or more production build paths do not enforce the lockfile.');
add('Database baseline migration', has('prisma/migrations/20261223000000_folio_initial_baseline/migration.sql'), 'A complete initial migration must be generated from the current Prisma schema before clean-install migration testing.');

const migrationRoot = join(root, 'prisma/migrations');
const migrations = existsSync(migrationRoot)
  ? readdirSync(migrationRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
  : [];
const migrationFiles = migrations.filter((name) => existsSync(join(migrationRoot, name, 'migration.sql')));
add('Migration SQL files', migrationFiles.length === migrations.length && migrations.length > 0,
  `${migrationFiles.length} SQL migration(s) found across ${migrations.length} migration director${migrations.length === 1 ? 'y' : 'ies'}.`);

const schema = has('prisma/schema.prisma') ? readFileSync(join(root, 'prisma/schema.prisma'), 'utf8') : '';
const modelCount = (schema.match(/^model\s+\w+/gm) || []).length;
const enumCount = (schema.match(/^enum\s+\w+/gm) || []).length;
add('Schema inventory', modelCount > 0 && enumCount > 0, `${modelCount} Prisma models and ${enumCount} enums detected.`, 'warning');

const dockerAvailable = (() => {
  // Avoid shelling out: static audit only records whether the Docker CLI exists in PATH.
  const path = process.env.PATH || '';
  return path.split(':').some((dir) => existsSync(join(dir, 'docker')));
})();
add('Docker CLI available', dockerAvailable, dockerAvailable ? 'Docker CLI found; daemon/build still require runtime verification.' : 'Docker CLI not found in this environment.', 'warning');

const blocked = checks.filter((item) => item.status === 'BLOCKER').length;
const warnings = checks.filter((item) => item.status === 'WARNING').length;
console.log(JSON.stringify({ audit: 'FOLIO Phase 14 static readiness', generatedAt: new Date().toISOString(), summary: { checks: checks.length, blockers: blocked, warnings }, checks }, null, 2));
if (blocked > 0) process.exitCode = 1;
