# Observability Guidelines

## Logging
Use structured logs with timestamp, severity, service, request/correlation ID and safe contextual identifiers. Do not log passwords, OTPs, access tokens, private farmer details or payment secrets.

## Metrics
Track service health, request latency/error rates, queue/job health where used, database health and business event volume. Define metric meaning and aggregation window.

## Tracing
Propagate correlation/trace IDs across client/API/service boundaries where supported.

## Alerts
Define actionable alerts for service outage, elevated errors, database availability, security events and failed critical workflows.

## Analytics distinction
Operational telemetry is not automatically business analytics. Business reports must use defined event semantics, privacy controls, freshness and deduplication.
