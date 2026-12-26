# LIMS Pro — Enterprise Hybrid SaaS Laboratory Information Management System

A complete, unified, multi-tenant **Hybrid SaaS LIMS** engineered to **ISO 15189** (Clinical Accuracy) and **ISO 9241 / WCAG 2.1** (Eye-Comfort UX) standards. Runs 100% offline-resilient inside each medical laboratory branch (`Local Edge Node`) while synchronizing in real time with the `Cloud SaaS Hub`, **Online Patient Portal**, and **Lab Owner Mobile Admin App** via Server-Sent Events (SSE) and Transactional Outbox Sync.

## Key Capabilities (Phases 0–4 Unified System)
- **16-Department Master Medical Catalog & Bilingual Abbreviations Engine:** All 7 clinical test types (`NUMERIC`, `PANEL`, `CALCULATED`, `QUALITATIVE`, `SEMI_QUANT`, `CULTURE`, `TEXT_RICH`), safe formula engine (`Friedewald LDL`, `CKD-EPI eGFR`, `HOMA-IR`, `eAG`, `Indirect Bilirubin`, `A/G Ratio`, `UIBC`, `Transferrin Sat%`, `Free/Total PSA Ratio`), dynamic age-in-days/gender/pregnancy/cycle reference ranges, clinical disambiguation tags, and sub-20ms Arabic/English/colloquial/abbreviation search.
- **15 Dedicated Interconnected Next.js Pages (`apps/web`):**
  1. `/` — Executive BI Dashboard (Revenue by Dept, Reagent Margin, Mobile Approvals, Edge Health)
  2. `/reception` — Fast Keyboard-First Reception (`F9`), Contracts & Doctors, Smart Tube Consolidation
  3. `/home-visits` — Home Visits & Phlebotomy Dispatch
  4. `/samples` — Specimen Barcodes, Accessioning, Rejection & Multi-Branch Transfer Manifests
  5. `/results` — 7-Type Result Entry, Delta Check, Auto-Formulas, Critical Value Alerts & Medical Approval
  6. `/archive` — Digital Clinical Archive & Multi-Tier Priority Search (`Priority 1 → 2 → 3`) + Full Patient Timelines
  7. `/catalog` — 16-Department Catalog & Bilingual Abbreviations Manager
  8. `/pricing` — Smart Re-Pricing Studio (Inline + Bulk `%`/Fixed + Dry-Run Preview + One-Click Rollback)
  9. `/contracts` — B2B Contracts/Insurance & Monthly Claims + Referring Doctors Commissions + Outsource Labs
  10. `/inventory` — Reagents & Consumables (Lot/Expiry, FEFO, Test-to-Reagent BOM Auto-Deduction)
  11. `/quality` — Internal Quality Control (Live SVG Levey-Jennings Chart + Westgard `1-2s/1-3s/2-2s`) + Critical Value Read-Back Log
  12. `/billing` — Cashbox Shifts (`Z-Report`), Expenses & Mobile Push Approvals
  13. `/notifications` — WhatsApp / SMS Result Delivery Center
  14. `/saas` — Super Admin SaaS Control Plane, One-Click Lab Provisioning, Ed25519 Offline Licensing, Hybrid Sync & Immutable Audit Trail
  15. `/login` — Secure Multi-Role Authentication
- **Unified Mobile Admin App (`apps/admin-mobile` — Expo React Native):** Every command executed on mobile (Re-Pricing, Bulk Re-Pricing + Rollback, Push Approvals, Home Visits Dispatch, Inventory Restock, Remote Medical Sign-Off, Staff Emergency Disable) mutates the shared PostgreSQL database and broadcasts live via **SSE (`/api/v1/realtime/events`)** to all open Web pages instantly.
- **Online Patient Portal (`apps/portal`):** Phone + Visit Access Code login, Financial Gate enforcement, Printable Reports, and Public QR Authenticity Verifier.
- **Local Print & Hardware Bridge (`apps/local-bridge`):** Silent `ZPL II` thermal barcode labels, `ESC/POS` receipts, and extensible ASTM/HL7 analyzer driver interface.

## Monorepo Workspaces

| Workspace | Stack & Role |
| :--- | :--- |
| `packages/shared-types` | Shared enums, Zod schemas, ISO Eye-Comfort Design Tokens, Specimen Tube Colors |
| `packages/license-crypto` | Ed25519 asymmetric offline license signer & verifier with 14-day grace window & anti-clock-rollback guard |
| `packages/clinical-engine` | Arabic/English normalizer, safe clinical formula evaluator, dynamic reference range engine, Smart Tube Consolidator, Priority Archive Ranker, UUIDv7 |
| `packages/db` | PostgreSQL 16 + Prisma (33 models, RLS, `pg_trgm`) + 16-Department Bilingual Master Catalog & Operational Seed |
| `apps/api` | NestJS Modular Monolith (18 controllers + SSE Realtime Event Bus, `MODE=edge \| cloud`) |
| `apps/web` | Next.js 15 Lab OS & Control Panel (15 dedicated pages, Soft Clinical Daylight & Dark Mode, 100% Pure SVG Icons, `Ctrl+K`) |
| `apps/portal` | Next.js 15 Mobile-First Online Patient Results & QR Verification Portal |
| `apps/admin-mobile` | React Native (Expo) Lab Owner Command App synchronized live with Web & DB |
| `apps/local-bridge` | Silent Local Print & Hardware Bridge (`ZPL II` / `ESC/POS`) |
| `deploy/edge` | One-click Hybrid Local Edge Docker Compose & installer script |

## Quick Start

```bash
# 1. Start PostgreSQL 16 & Redis 7
pnpm docker:up

# 2. Install, generate Prisma client, push 33-table schema & seed Master Catalog
pnpm install
pnpm db:generate
pnpm db:push
pnpm db:seed

# 3. Run full build, typecheck, unit tests & live PostgreSQL E2E tests
pnpm build
pnpm typecheck
pnpm test
pnpm --filter @lims/api test:e2e

# 4. Launch all apps
pnpm dev
```

### Demo Accounts (`tenantSlug: alnoor-lab`, Password: `Admin@123`)
`owner` • `superadmin` • `consultant` • `chemist` • `phleb` • `reception` • `accountant`
