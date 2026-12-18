# Backend Guidelines

## Responsibilities
Backend owns business rules, authorization, validation, state transitions, persistence, audit and analytics semantics. Clients must not be trusted to enforce these rules.

## Core rules
- Use explicit service/domain boundaries.
- Validate DTOs/input at the API boundary and enforce invariants in domain/application logic.
- Enforce farm ownership and partner scope on every resource operation.
- Use database constraints for critical uniqueness/integrity rules where possible.
- Use transactions for multi-step changes such as DDDP assignment/reassignment and verification decisions.
- Preserve audit history.
- Return only approved public farm fields to customer endpoints.
- Use pagination and bounded filters for list/search endpoints.
- Add idempotency where retries could duplicate side effects.
- Instrument events with stable names and precise semantics.

## Future transaction systems
Do not enable bookings/payments in Phase 1. When approved, design idempotent payment handling, reconciliation, refund/payout state machines, webhook verification and financial audit as a separate reviewed workstream.
