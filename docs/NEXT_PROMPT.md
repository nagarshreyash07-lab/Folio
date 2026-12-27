Continue FOLIO from the attached zip. Read CLAUDE.md, docs/HANDOFF.md, docs/LOCAL_SETUP.md and
docs/SITEMAP_PROPOSAL.md (approved) and the code before changing anything.

Already verified: install, typecheck, build, 102 tests, migrations on an empty database with no drift.
Not verified: start:local, my existing database, anything Razorpay, any page in a browser.

Rules: don't rewrite working modules without a reason; no manuscript downloads; reader notes and marks
never in the database; money and coin changes need tests; never fake a payment or payout; schema changes
need a new migration.
Shares: resale seller 40% coins, buyer 10% coins, author 40%, Folio 10%; 1 coin = ₹1.
New book and gift split: Folio __%, author __% (currently 85/15).
UI feedback: ______

Do in order: finish the permission audit (roles and ownership) and write a Razorpay TEST-key end-to-end
script I can run; finish navigation; finish the UI; community; release.
My setup: Windows, PowerShell, C:\Codingthings\FOLIO, existing database, Poppler through winget.
Update docs/HANDOFF.md as you go and say what was and wasn't tested.
