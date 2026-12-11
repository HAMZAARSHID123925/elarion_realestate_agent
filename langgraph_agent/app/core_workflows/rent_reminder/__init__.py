"""
Rent reminders and arrears (Phase 5), on the Neon rent ledger:

  ledger.py        charges, payments, reminders, per-company rules and currency
  rules.py         what the daily scan does for one charge
  messages.py      reminder texts and WhatsApp template parameters
  service.py       the daily scan (job rent_reminder_scan) and rent escalations
  conversation.py  tenants asking about rent / saying they paid
  decisions.py     staff confirm / reject / mark paid / hold
  daily.py         optional in-process daily run (RENT_SCHEDULER_ENABLED)
"""
