# Implementation Plan
Fresh build, partly hand-coded and partly with an AI agent. No fixed launch date. Finish each step's checks before starting the next.

## Step 1 — Foundation
- F-101 Monorepo, Docker Compose, CI. Check: one command starts everything locally.
- F-102 Schema: users, roles, districts, farms, audit log. Check: migrations run on an empty database.
- F-103 Login and roles. Check: each role is refused on other roles' APIs.
- F-104 District control and translation setup.

## Step 2 — Farmer portal
- F-201 Register and profile. Check: duplicate phone or email is refused.
- F-202 Farm draft and details. Check: a farmer cannot access another farmer's farm.
- F-203 Photo upload. Check: type and size validated on the server.
- F-204 Preview, submit, status. Check: only listed lifecycle moves work.

## Step 3 — Admin/Staff dashboard
- F-301 Review queue, correction, approve, reject. Check: every decision is audited.
- F-302 Capacity approval. Check: suggested and approved values stay separate.
- F-303 District control and staff district scope.
- F-304 Manual DDDP assignment. Check: same district, one active per farm.

## Step 4 — Customer website
- F-401 Explore, search, farm page, call/WhatsApp, share. Analytics events start here.

## Step 5 — Customer mobile app
- F-501 Same features as F-401 on the same API.

## Step 6 — DDDP portal
## Step 7 — Franchise and Independent Partner portals
Needs detailed requirements first. Phase 2 and 3 stay out of scope.

## Release gate
Security review, role tests, backup restore test, smoke tests in Tamil and English.
