# TTPS Data Flow

## Farmer onboarding and farm publication
Farmer registers → creates farm draft → enters farm details/media → previews → submits application → authorized staff/admin reviews → correction request or decision → Admin approval → eligible public listing is exposed to customer discovery.

## DDDP support and assignment
Farmer submits farm application → requests DDDP support → request is visible to authorized operations → authorized Staff/Admin validates district and DDDP status → assigns/reassigns DDDP → assignment history is retained → DDDP supports farmer. DDDP support does not replace Admin farm approval.

## Customer discovery
Customer opens app → searches/selects location → backend returns approved public farms → customer opens farm detail → sees approved details/capacity → requests directions or clicks call/WhatsApp → analytics records the corresponding action event.

## Analytics
Client/server event → validation and privacy filtering → event storage/aggregation → governed report → authorized Admin interprets metrics. Clearly distinguish raw events, deduplicated metrics and inferred insights.

## Future transaction flow
Booking, payment, QR check-in, refunds and payouts are Phase 2. Do not implement as Phase 1 behavior. Before activation, define full lifecycle, idempotency, reconciliation, failure handling, accounting, audit and operational ownership.
