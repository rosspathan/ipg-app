# Security architecture

- Route custodial withdrawal approvals through the server-side admin review RPC, never browser-side counts, to keep authorization and release atomic.
- Treat the withdrawal review queue as application-level approval, not cryptographic multi-signature custody; the existing signing wallet remains single-signature until an explicitly approved custody migration.
- Keep an explicit completion checklist for security hardening so partially verified or permission-blocked controls are not reported as fully enforced.
