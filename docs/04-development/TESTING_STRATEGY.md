# Testing Strategy

## Test layers
- Unit tests for domain rules and validation.
- Integration tests for database transactions, repositories and API authorization.
- Contract tests for API request/response behavior.
- End-to-end tests for critical user journeys.
- Security tests for role boundaries, IDOR and privilege escalation.
- Regression tests for existing features.
- Performance tests for discovery/search and reporting where appropriate.

## Critical TTPS scenarios
1. Customer can browse public farms without mandatory login.
2. Customer cannot see unapproved/suspended farms.
3. Farmer A cannot read/update Farmer B's farm.
4. Farmer can manage multiple farms they are authorized to manage.
5. Farmer cannot approve or publish own farm as verified.
6. Suggested capacity is distinct from approved capacity.
7. DDDP assignment requires same district.
8. A farm cannot have two active DDDP assignments.
9. One DDDP can support multiple farms.
10. Reassignment preserves prior assignment history.
11. Staff cannot perform Admin-only actions without explicit permission.
12. Independent Partner retains own branding.
13. Public APIs do not expose private farmer email.
14. WhatsApp/call click analytics do not claim completed contact.
15. Phase 1 does not create booking/payment/availability state.

## Completion evidence
Record test command, environment, test count, pass/fail and known limitations. Do not claim tests passed unless actually executed.
