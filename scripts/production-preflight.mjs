import { readFileSync } from 'node:fs';

const envPath = process.argv[2] || '.env.production';
let source;
try { source = readFileSync(envPath, 'utf8'); }
catch { console.error(`Cannot read ${envPath}. Copy ops/.env.production.example and configure it.`); process.exit(2); }
const values = Object.fromEntries(source.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#') && line.includes('=')) .map(line => { const i=line.indexOf('='); return [line.slice(0,i), line.slice(i+1).replace(/^['"]|['"]$/g,'')]; }));
const required = ['WEB_URL','API_URL','NEXT_PUBLIC_API_URL','POSTGRES_USER','POSTGRES_PASSWORD','REDIS_PASSWORD','S3_ACCESS_KEY_ID','S3_SECRET_ACCESS_KEY','SESSION_SECRET','RESEND_API_KEY','RESEND_FROM_EMAIL'];
const failures=[];
for (const key of required) {
  const v=values[key] || '';
  if (!v || /REPLACE_WITH|example\.com|replace-this/i.test(v)) failures.push(`${key} is missing or still a placeholder`);
}
if ((values.SESSION_SECRET || '').length < 32) failures.push('SESSION_SECRET must contain at least 32 characters');
for (const key of ['WEB_URL','API_URL','NEXT_PUBLIC_API_URL']) {
  try { const u=new URL(values[key]); if (u.protocol !== 'https:') failures.push(`${key} must use HTTPS in production`); }
  catch { failures.push(`${key} must be an absolute URL`); }
}
if (failures.length) { console.error('Production preflight failed:\n- '+failures.join('\n- ')); process.exit(1); }
console.log('Production environment preflight passed. This checks configuration only; it does not prove runtime readiness.');
