# Monitoring and Reporting

Define service-level indicators only after observing the deployed architecture.

Suggested operational signals:
- API availability, latency and error rate.
- Database availability and connection saturation.
- Background job/queue failures where applicable.
- Authentication and authorization failure patterns.
- Media upload failures.
- Farm application queue age.
- Analytics ingestion and aggregation freshness.
- Deployment health and rollback events.

For each alert define severity, threshold, owner, response steps and escalation. Avoid alerting on unvalidated assumptions.
