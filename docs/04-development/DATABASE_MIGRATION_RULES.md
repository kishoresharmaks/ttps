# Database Migration Rules

1. Inspect current schema and migration history first.
2. Explain the business need and affected data before writing a migration.
3. Prefer additive, backward-compatible changes.
4. Never drop/rename columns or delete data without explicit approval and a recovery plan.
5. Add constraints/indexes with production impact considered.
6. Test migrations against representative data and rollback/forward recovery.
7. Use transactions where supported and safe.
8. Never edit an already-applied migration to disguise a schema change.
9. Keep ORM models, migration files, generated clients and schema docs synchronized.
10. Record migration owner, risk, validation and deployment order.
11. Never run destructive production migrations without explicit authorization.
