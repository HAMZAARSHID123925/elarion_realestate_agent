# Chat update: 17 Dec 2026, final A/B table, production model recommendation, push

## 1. What I did
- **Finished the A/B table:** OpenAI gpt-4.1-mini, OpenAI gpt-5.4-mini and Groq gpt-oss-120b, comparing quality, latency and cost per 1,000 conversations.
  - Groq has only 7 free requests left today (reset in about 22 h), and a full 15-turn run needs about 37 calls. So the Groq column combines two earlier real Groq runs:
    - this morning's 7 transcript turns;
    - the 10 handbook questions from the test suite.
- **Compared like for like:** the same 7 transcript turns (16 Dec, 3 turns; 17 Dec, 4 turns) on all three models.
- **Checked the live WhatsApp test** on gpt-4.1-mini (see 2).
- **Committed** the reports, ran gitleaks on every commit to be pushed, and pushed to `new-frontend` (see 2).

## 2. Results

**A/B table (real pipeline on dev):**

| | OpenAI gpt-4.1-mini | OpenAI gpt-5.4-mini | Groq gpt-oss-120b |
|---|---|---|---|
| Quality: the 2 live transcripts (7 turns) | 7/7 | 7/7 | 7/7 |
| Quality: 6 policy questions + pet question (8 turns) | **8/8** | 7/8 (credit-card question sent to the rent team) | not run today (quota); 10/10 handbook questions in the test suite |
| Quality overall | **15/15** | 14/15 | 17/17 on the turns it ran |
| Latency, same 7 turns: avg per turn | 8.9 s | 8.4 s | 8.7 s |
| Latency: LLM time per turn | 2.8 s | 2.4 s | about 1 s |
| Latency: policy questions (retrieval included) | 12–19 s | 12–19 s | not measured |
| Tokens per turn (in / out) | 1,324 / 88 | 1,242 / 86 | 971 / 596 (shows its reasoning) |
| Price per 1M tokens (in / out) | $0.40 / $1.60 | $0.75 / $4.50 | $0.33 / $0.71 |
| **Cost per 1,000 four-turn conversations** | **≈ $2.70** | ≈ $5.30 | ≈ $3.00 |
| Limits | paid; billing limit set | paid | free tier: 100 requests a day for 120b (one busy day's testing used it all) |

How these were worked out:
- **Cost:** measured tokens per turn × 4 turns × the official price, with no prompt caching. Caching would lower OpenAI further.
- **Prices:** OpenAI from developers.openai.com/api/docs/pricing; Groq from its published price for gpt-oss-120b.

**Live WhatsApp test on gpt-4.1-mini (+923710151072, 7 turns):**
- All 7 replies were correct.
  - "I have some questions about policy" → "Sure, go ahead…", with no stale flow, policy search or escalation (fixes A, B, C).
  - Pet, late fee and entry notice → answered from the handbook with the section cited. The late fee is now right: $70 for paying on the 8th.
  - "Also my kitchen sink is leaking" → acknowledged first, then a safety tip (F).
  - "When is rent due" → answered from your account, and the plumber request kept open with "keep or close?" (D).
- One needless hand-off: the pet answer was complete, but the model labelled it "partial". That opened **escalation #139** and sent a real Slack alert.
- Latency: 12–30 s per reply (target 5 s). The pipeline accounts for 10–29 s of that, and Meta's send for 1.3–2.5 s.

**Push:**
- gitleaks 8.30.1 on all 18 commits to be pushed (`origin/new-frontend..HEAD`): no leaks found.
- Pushed to `new-frontend`.
- `main` not touched.

## 3. Before/after

| | Before | After |
|---|---|---|
| Production model choice | Groq gpt-oss-120b (free tier, 100 requests a day) | Recommendation: OpenAI gpt-4.1-mini (see 4.1) |
| `new-frontend` on GitHub | 18 commits behind | Up to date (gitleaks clean) |
| Live behaviour (bugs A–F) | Stale flow, wrong escalation, no acknowledgement, auto-close | All right live; one over-cautious hand-off left |

## 4. Questions/decisions
1. **Production model: my recommendation is OpenAI gpt-4.1-mini.**
   - It's the only model with 15/15 checks.
   - It's the cheapest of the three per conversation (≈ $2.70 per 1,000, against ≈ $3.00 for Groq and ≈ $5.30 for gpt-5.4-mini).
   - It has no daily cap.
   - Groq's faster LLM (about 1 s against 2.8 s) doesn't show in the end-to-end time (8.7 s against 8.9 s), because the database and retrieval take most of each turn.
   - gpt-5.4-mini is a bit faster but twice the price and misrouted one question.

   Moving `main` to OpenAI means adding `LLM_PROVIDER=openai`, `OPENAI_MODEL=gpt-4.1-mini` and an `OPENAI_API_KEY` to the main `.env`. That needs your approval, a preview and a backup first. Do you want that?
2. **Hand-off fix:** stop the needless hand-off when the answer is complete. My proposal: hand off only when the reply itself says part of the answer is missing. Also close escalation #139 in the dev database?
3. **Latency fixes:** start on L1–L5 (connection pool, one state read per turn, logs after the reply, cached tenant lookup)? That's what will get replies under 5 s.
4. **Claude Haiku:** add an `OPENROUTER_API_KEY` to `.env.test` if you want it in the table.
5. **Old namespace:** delete the old Pinecone namespace `policy-docs-dev` (2 vectors, unused)?
6. **Escalation #89:** close it (the old pet question from before the handbook)?

## 5. Next step
- **Waiting on your answers** to 4.1 and 4.2. I'd suggest doing the hand-off fix and latency fixes L1–L5 before you decide about production.
- **Live servers:** still running on dev with gpt-4.1-mini, and the log monitor is on.
