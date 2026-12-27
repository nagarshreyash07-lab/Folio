// End-to-end run with Razorpay TEST keys, plus cross-account permission checks.
//   1. pnpm start:local      (leave it running, with ClamAV ready)
//   2. pnpm e2e:razorpay     (second terminal)
// It creates test books, orders, coins and refunds in the database the running API uses.
// You pay in your browser with Razorpay test methods. Nothing is simulated and no payout is recorded as paid.
import { createServer } from 'node:http';
import { exec } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';

if (existsSync('.env')) for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim().replace(/^"(.*)"$/, '$1');
}
const env = process.env;
const stop = (message) => { console.error(`\nSTOPPED: ${message}`); process.exit(1); };
if (env.NODE_ENV === 'production') stop('not for production.');
if (!env.RAZORPAY_KEY_ID?.startsWith('rzp_test_')) stop('RAZORPAY_KEY_ID in .env must be a TEST key (rzp_test_...).');
if (!env.RAZORPAY_KEY_SECRET || !env.RAZORPAY_WEBHOOK_SECRET) stop('set RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET (any long random text) in .env.');
if (env.FOLIO_RESALE_ENABLED !== 'true' || !env.FOLIO_RESALE_AUTHOR_ROYALTY_BPS || !env.FOLIO_RESALE_PLATFORM_FEE_BPS) stop('set FOLIO_RESALE_ENABLED=true, FOLIO_RESALE_AUTHOR_ROYALTY_BPS=4000 and FOLIO_RESALE_PLATFORM_FEE_BPS=1000 in .env, then restart the site.');
if (!env.SEED_PASSWORD) stop('set SEED_PASSWORD in .env to the password of the @folio.local test accounts.');

const API = env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
const ORIGIN = new URL(env.WEB_URL ?? 'http://localhost:3000').origin;
const PAY_PORT = Number(env.E2E_PAY_PORT ?? 4545);

const rl = createInterface({ input: process.stdin, output: process.stdout });
console.log(`This writes test data through ${API}. Do not run it against real customer data.`);
if (!process.argv.includes('--yes') && (await rl.question('Type YES to continue: ')).trim() !== 'YES') stop('cancelled.');
rl.close();

let passed = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ok    ${name}`); }
  else { failures.push(name); console.log(`  FAIL  ${name} ${detail}`); }
}
const step = (name) => console.log(`\n== ${name}`);

async function call(who, method, path, body, headers = {}) {
  const form = body instanceof FormData;
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Origin: ORIGIN, ...(who?.cookie ? { Cookie: who.cookie } : {}), ...(body && !form ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? (form ? body : JSON.stringify(body)) : undefined,
  }).catch((error) => stop(`cannot reach the API (${error.message}). Is pnpm start:local running?`));
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}
/** A call that must succeed; anything else ends the run. */
async function must(who, method, path, body, headers) {
  const r = await call(who, method, path, body, headers);
  if (r.status >= 300) stop(`${method} ${path} as ${who?.name ?? 'nobody'} returned ${r.status}: ${JSON.stringify(r.data).slice(0, 300)}`);
  return r.data;
}
async function denied(who, method, path, body, label, headers) {
  const r = await call(who, method, path, body, headers);
  check(`denied: ${label}`, [401, 403, 404].includes(r.status), `(got ${r.status})`);
}

async function login(name) {
  const r = await call(null, 'POST', '/auth/login', { email: `${name}@folio.local`, password: env.SEED_PASSWORD });
  if (r.status >= 300) stop(`cannot sign in as ${name}@folio.local (${r.status}). Check SEED_PASSWORD, or wait if rate limited.`);
  const cookie = r.headers.getSetCookie().find((c) => c.startsWith('folio_session=')).split(';')[0];
  const who = { name, cookie };
  who.id = (await must(who, 'GET', '/auth/me')).user.id;
  return who;
}

function tinyPdf(text) {
  const stream = `BT /F1 18 Tf 40 100 Td (${text}) Tj ET`;
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>',
    `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const RIGHTS = ['ONLINE_READING', 'DOWNLOAD', 'PRINTING', 'OFFLINE_ACCESS', 'REDISTRIBUTION', 'COMMERCIAL_DISTRIBUTION', 'RESALE', 'OWNERSHIP_TRANSFER'];

async function publishBook(people, label, priceMinor) {
  const { author, admin, reader2 } = people;
  const title = `E2E ${label} ${Date.now()}`;
  const form = new FormData();
  form.set('title', title);
  form.set('file', new Blob([tinyPdf(title)], { type: 'application/pdf' }), 'e2e.pdf');
  const up = await must(author, 'POST', '/manuscripts', form);
  const id = up.publication.id;
  if (up.publication.file.status !== 'CLEAN') stop(`the manuscript was not scanned clean (${up.scanMessage}). Wait for ClamAV and run again.`);
  await denied(reader2, 'GET', `/manuscripts/me/${id}`, undefined, 'a reader opening an author manuscript');
  await must(author, 'PATCH', `/publications/${id}`, { priceMinor: String(priceMinor), currency: 'INR', description: 'End-to-end test book.' });
  const application = { licenceType: 'Original work', rightsHolderName: 'Test Author', ownershipBasis: 'Author', territoryMode: 'WORLDWIDE', territories: [], rights: RIGHTS.map((rightType) => ({ rightType, allowed: ['ONLINE_READING', 'COMMERCIAL_DISTRIBUTION', 'RESALE', 'OWNERSHIP_TRANSFER'].includes(rightType) })) };
  const licence = await must(author, 'POST', `/licences/publications/${id}/applications`, application);
  const evidence = new FormData();
  evidence.set('documentType', 'RIGHTS_DECLARATION');
  evidence.set('file', new Blob([tinyPdf('rights')], { type: 'application/pdf' }), 'rights.pdf');
  await must(author, 'POST', `/licences/${licence.id}/evidence`, evidence);
  await must(author, 'POST', `/licences/${licence.id}/submit`);
  await denied(author, 'POST', `/licences/review/${licence.id}/claim`, undefined, 'an author reviewing their own licence');
  await must(admin, 'POST', `/licences/review/${licence.id}/claim`);
  await must(admin, 'POST', `/licences/review/${licence.id}/decision`, { decision: 'APPROVE', publicReason: 'Approved by the end-to-end test.', internalNotes: '' });
  await denied(author, 'POST', `/admin/publications/${id}/publish`, undefined, 'an author publishing through the admin route');
  await must(admin, 'POST', `/admin/publications/${id}/publish`);
  console.log(`  published "${title}" at ₹${priceMinor / 100}`);
  return { id, title };
}

/** Serves Razorpay Checkout on localhost and waits for you to pay. */
async function payInBrowser(order, label) {
  const options = JSON.stringify({ key: order.keyId, order_id: order.providerOrderId, amount: Number(order.amountMinor), currency: order.currency, name: 'FOLIO test', description: label });
  let server;
  const result = await new Promise((resolve) => {
    server = createServer((req, res) => {
      if (req.method === 'POST' && req.url === '/done') {
        let raw = ''; req.on('data', (c) => { raw += c; });
        req.on('end', () => { res.end('ok'); resolve(JSON.parse(raw)); });
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(`<!doctype html><title>FOLIO test payment</title><h2>${label}: ₹${Number(order.amountMinor) / 100}</h2><button id="pay">Pay (test mode)</button>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>const o=${options};o.handler=async(r)=>{await fetch('/done',{method:'POST',body:JSON.stringify(r)});document.body.textContent='Paid. Return to the terminal.'};
document.getElementById('pay').onclick=()=>new Razorpay(o).open();</script>`);
    }).listen(PAY_PORT, '127.0.0.1', () => {
      const url = `http://localhost:${PAY_PORT}/`;
      console.log(`  PAY NOW: ${url}  (${label}). Use a test card or UPI success@razorpay.`);
      if (process.platform === 'win32') exec(`start "" "${url}"`);
    });
  });
  server.closeAllConnections(); server.close();
  return result;
}

async function payAndVerify(buyer, stranger, order, label, recover = false) {
  const paid = await payInBrowser(order, label);
  if (recover) {
    // The app lost the Checkout reply: recovery must work from Razorpay's own records.
    await denied(stranger, 'POST', `/payments/orders/${order.orderId}/sync`, undefined, "recovering another person's order");
    let s;
    for (let i = 0; i < 10; i++) { s = await must(buyer, 'POST', `/payments/orders/${order.orderId}/sync`); if (s.accessGranted) break; await new Promise((done) => setTimeout(done, 3000)); }
    check(`${label}: recovered without the Checkout reply`, s.accessGranted === true, JSON.stringify(s));
    return;
  }
  await denied(stranger, 'POST', `/payments/orders/${order.orderId}/verify`, paid, "verifying another person's order");
  const forged = await call(buyer, 'POST', `/payments/orders/${order.orderId}/verify`, { ...paid, razorpay_signature: '0'.repeat(64) });
  check('a wrong payment signature is refused', forged.status === 403, `(got ${forged.status})`);
  let r;
  for (let i = 0; i < 10; i++) {
    r = await call(buyer, 'POST', `/payments/orders/${order.orderId}/verify`, paid);
    if (r.status !== 409) break; // 409 = not captured yet
    await new Promise((done) => setTimeout(done, 3000));
  }
  if (r.status === 409) stop('the payment was authorised but not captured. Turn on automatic capture in the Razorpay test dashboard.');
  check(`${label}: payment verified and access granted`, r.status < 300 && r.data.accessGranted !== false, JSON.stringify(r.data));
  const again = await call(buyer, 'POST', `/payments/orders/${order.orderId}/verify`, paid);
  check('verifying twice is harmless', again.status < 300 && again.data.status === 'PAID', `(got ${again.status})`);
}

const coins = async (who) => Number((await must(who, 'GET', '/me/transfers/wallet')).balanceMinor);
const entry = async (who, bookId) => (await must(who, 'GET', '/library')).items?.find((i) => (i.publication?.id ?? i.publicationId) === bookId)
  ?? (await must(who, 'GET', '/library')).find?.((i) => (i.publication?.id ?? i.publicationId) === bookId);
const has = async (who, bookId) => (await entry(who, bookId))?.status === 'ACTIVE';
const royalties = async (author, title) => (await must(author, 'GET', '/payments/earnings')).royalties.filter((r) => r.title === title);

async function openReader(who, bookId) {
  let r;
  for (let i = 0; i < 40; i++) {
    r = await call(who, 'POST', '/reader/sessions', { publicationId: bookId });
    if (r.status !== 409) return r;
    await new Promise((done) => setTimeout(done, 3000));
  }
  return r;
}

step('Sign in');
const people = {};
for (const name of ['admin', 'author', 'reader1', 'reader2']) people[name] = await login(name);
const { admin, author, reader1, reader2 } = people;

step('Signed out and wrong-role access');
for (const path of ['/admin/overview', '/admin/users', '/admin/resale', '/admin/finance/reconciliation', '/admin/finance/orders', '/admin/payments/gifts', '/admin/moderation/queue', '/admin/publications/ready', '/licences/review/queue']) {
  await denied(null, 'GET', path, undefined, `signed out GET ${path}`);
  await denied(reader1, 'GET', path, undefined, `reader GET ${path}`);
  await denied(author, 'GET', path, undefined, `author GET ${path}`);
}
await denied(reader1, 'PATCH', `/admin/users/${reader2.id}/admin`, { admin: true }, 'a reader granting administrator');
await denied(reader1, 'GET', '/manuscripts/me', undefined, 'a reader using author routes');

step('Publish two books (upload, scan, rights, review)');
const bookA = await publishBook(people, 'resale', 50000);
const bookB = await publishBook(people, 'gift', 10000);

step('New purchase');
const first = await must(reader1, 'POST', '/payments/checkout', { publicationId: bookA.id, idempotencyKey: randomUUID() });
await payAndVerify(reader1, reader2, first, 'Buy book A');
check('buyer has the book', await has(reader1, bookA.id));
const share = Number(env.FOLIO_SPLIT_NEW_FOLIO_BPS ?? 8500);
check('author royalty follows the configured split', Number((await royalties(author, bookA.title))[0]?.netMinor) === 50000 - (50000 * share) / 10000);

step('Protected reading');
const session1 = await openReader(reader1, bookA.id);
check('owner can open the reader (needs the reader worker and Poppler)', session1.status < 300, JSON.stringify(session1.data));
const readerHeaders = { 'X-Folio-Reader-Token': session1.data.accessToken };
if (session1.status < 300) {
  const page = await call(reader1, 'GET', `/reader/sessions/${session1.data.sessionId}/assets/1`, undefined, readerHeaders);
  check('page 1 loads', page.status === 200);
  await denied(reader2, 'GET', `/reader/sessions/${session1.data.sessionId}/assets/1`, undefined, "using another person's reader session", readerHeaders);
}
await denied(reader2, 'POST', '/reader/sessions', { publicationId: bookA.id }, 'reading a book you do not own');

step('Resale');
const owned = await entry(reader1, bookA.id);
const entitlementId = owned.entitlementId ?? owned.id;
await denied(reader2, 'POST', '/me/transfers/listings', { entitlementId, priceMinor: '50000' }, "listing another person's copy");
await denied(reader2, 'GET', `/library/${entitlementId}/history`, undefined, "another person's book history");
const listing = await must(reader1, 'POST', '/me/transfers/listings', { entitlementId, priceMinor: '50000' });
await denied(reader2, 'POST', `/me/transfers/listings/${listing.id}/cancel`, undefined, "cancelling another person's listing");
await denied(reader1, 'POST', '/payments/resale-checkout', { listingId: listing.id, idempotencyKey: randomUUID() }, 'buying your own listing');
const before = { seller: await coins(reader1), buyer: await coins(reader2) };
const resale = await must(reader2, 'POST', '/payments/resale-checkout', { listingId: listing.id, idempotencyKey: randomUUID() });
await payAndVerify(reader2, reader1, resale, 'Resale of book A');
check('buyer has the book, seller does not', await has(reader2, bookA.id) && !(await has(reader1, bookA.id)));
check('seller gets 40% in coins', (await coins(reader1)) - before.seller === 20000);
check('buyer gets 10% in coins', (await coins(reader2)) - before.buyer === 5000);
check('author gets 40% royalty', (await royalties(author, bookA.title)).some((r) => r.netMinor === '20000'));
if (session1.status < 300) await denied(reader1, 'GET', `/reader/sessions/${session1.data.sessionId}/assets/1`, undefined, "seller's old reader session after resale", readerHeaders);
const refundResold = await call(admin, 'POST', `/admin/payments/orders/${first.orderId}/refunds`, { amountMinor: '50000', reason: 'E2E: must be refused', idempotencyKey: randomUUID() });
check('a resold copy cannot be refunded to its seller', refundResold.status === 409, `(got ${refundResold.status})`);

step('Gift with coins');
const link = await call(reader1, 'POST', '/me/connections', { userId: reader2.id });
if (![201, 200, 409].includes(link.status)) stop(`connection request failed: ${JSON.stringify(link.data)}`);
let pair = (await must(reader2, 'GET', '/me/connections'));
for (const c of pair.filter((c) => c.incoming)) await must(reader2, 'POST', `/me/connections/${c.id}/accept`);
const connection = (await must(reader1, 'GET', '/me/connections')).find((c) => c.accepted);
if (!connection) stop('reader1 and reader2 are not connected.');
await denied(author, 'GET', `/me/connections/${connection.id}/messages`, undefined, "reading other people's chat");
await denied(author, 'POST', '/payments/gifts', { connectionId: connection.id, publicationId: bookB.id, idempotencyKey: randomUUID() }, 'gifting through a connection you are not in');
const beforeGift = await coins(reader1);
const giftKey = randomUUID();
const gift = { connectionId: connection.id, publicationId: bookB.id, idempotencyKey: giftKey };
await must(reader1, 'POST', '/payments/gifts', gift);
await must(reader1, 'POST', '/payments/gifts', gift);
check('coins are taken once for a repeated gift request', beforeGift - (await coins(reader1)) === 10000);
check('recipient has the gift', await has(reader2, bookB.id));
const giftOrder = (await must(admin, 'GET', '/admin/payments/gifts')).find((g) => g.title === bookB.title);
await denied(reader1, 'POST', `/admin/payments/gifts/${giftOrder.id}/reverse`, { reason: 'E2E reader attempt' }, 'a reader reversing a gift');
await must(admin, 'POST', `/admin/payments/gifts/${giftOrder.id}/reverse`, { reason: 'E2E gift reversal' });
check('gift reversal returns coins and removes access', (await coins(reader1)) === beforeGift && !(await has(reader2, bookB.id)));

const sent = (await must(reader1, 'GET', '/payments/my-gifts')).find((g) => g.title === bookB.title);
const got = (await must(reader2, 'GET', '/payments/my-gifts')).find((g) => g.title === bookB.title);
check('both sides see the gift, marked reversed', sent?.direction === 'SENT' && got?.direction === 'RECEIVED' && sent.reversed);
check("others do not see it", !(await must(author, 'GET', '/payments/my-gifts')).some((g) => g.title === bookB.title));
check('admin refund list loads', Array.isArray(await must(admin, 'GET', '/admin/finance/orders')));
check('moderation queue loads', Array.isArray((await must(admin, 'GET', '/admin/moderation/queue')).userReports));

step('Purchase with coins, then full refund');
const beforeCoins = await coins(reader1);
const part = await must(reader1, 'POST', '/payments/checkout', { publicationId: bookB.id, idempotencyKey: randomUUID(), coinMinor: '5000' });
check('coins reduce the amount to pay', part.amountMinor === '5000', `(to pay ${part.amountMinor})`);
await payAndVerify(reader1, reader2, part, 'Buy book B with coins', true);
const refund = await must(admin, 'POST', `/admin/payments/orders/${part.orderId}/refunds`, { amountMinor: '5000', reason: 'E2E full refund', idempotencyKey: randomUUID() });
console.log(`  refund status at Razorpay: ${refund.status}`);
if (refund.status === 'PROCESSED') check('full refund returns coins and removes access', (await coins(reader1)) === beforeCoins && !(await has(reader1, bookB.id)));
else console.log('  NOT CHECKED: the refund is still pending. It settles through the refund webhook or Admin reconciliation.');

step('Royalty review and payout (prepared, then cancelled; no money is claimed as paid)');
const due = (await royalties(author, bookA.title)).filter((r) => r.status === 'ACCRUED');
await denied(author, 'POST', `/admin/royalties/${due[0].id}/payable`, { reason: 'E2E author attempt' }, 'an author approving their own royalty');
await must(admin, 'POST', `/admin/royalties/${due[0].id}/payable`, { reason: 'E2E review' });
const payout = await must(admin, 'POST', '/admin/payouts', { royaltyIds: [due[0].id], notes: 'E2E, do not pay' });
await denied(author, 'POST', `/admin/payouts/${payout.id}/paid`, { externalReference: 'NOT-REAL' }, 'an author marking a payout paid');
await must(admin, 'POST', `/admin/payouts/${payout.id}/cancel`, { reason: 'E2E cleanup, no transfer made' });
check('cancelled payout leaves the royalty payable', (await royalties(author, bookA.title)).find((r) => r.id === due[0].id).status === 'PAYABLE');

console.log(`\n${passed} passed, ${failures.length} failed.`);
for (const name of failures) console.log(`  - ${name}`);
console.log('Not covered: Razorpay webhooks (needs a public tunnel to /api/v1/payments/webhooks/razorpay), partial refunds, real bank payouts.');
process.exitCode = failures.length ? 1 : 0;
