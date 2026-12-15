# Security hardening

- [x] Save the confirmed $500 withdrawal review threshold.
- [x] Add the self-approval constraint, account status history, first-withdrawal cooldown and device/IP review queue.
- [x] Connect the request screen and admin review page; confirm signed-out access is refused.
- [ ] Restrict two approvals to three designated admins — waiting for the three admin identities.
- [ ] Deploy true on-chain 2-of-3 signing — requires designated signer wallets and an approved custody migration; current hot wallet is still single-signature.
- [ ] Complete global session invalidation and banned_at enforcement on every API request — follow-up migration was declined; current checks cover withdrawals, not every API.
- [ ] Harden KYC approval actor validation, require reasons for every status change, cover auth-provider ban changes and reject unauthorized changes explicitly — additional database work requires approval.
- [ ] Reconcile cooldown interpretation for accounts aged 3–29 days and extend review enforcement to all withdrawal paths — further database work and verification required.
- [ ] Verify approvals, rejection refunds and session revocation signed in — no sandbox session available for this externally managed Supabase project.
