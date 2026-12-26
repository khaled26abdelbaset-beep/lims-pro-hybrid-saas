# LIMS Pro — Enterprise Hybrid SaaS Laboratory Information Management System

A full-stack, multi-tenant **Hybrid SaaS LIMS** engineered to **ISO 15189** (Clinical Accuracy) and **ISO 9241 / WCAG 2.1** (Eye-Comfort UX) standards. Runs 100% offline-resilient inside each medical laboratory branch (`Local Edge Node`) while synchronizing seamlessly with the central `Cloud SaaS Hub`, Online Patient Portal, and **Lab Owner Mobile Admin App**.

## Monorepo Architecture

| Workspace | Purpose |
| :--- | :--- |
| `packages/shared-types` | Shared TypeScript enums, Zod DTOs, specimen tube colors, and ISO Eye-Comfort Design Tokens |
| `packages/license-crypto` | Ed25519 asymmetric offline license signer & verifier with 14-day grace period & anti-clock-rollback guard |
| `packages/clinical-engine` | Arabic/English normalizer, safe clinical formula evaluator (LDL Friedewald, CKD-EPI eGFR, HOMA-IR, etc.), dynamic age-in-days/gender/cycle reference ranges, Smart Tube Consolidation, and Multi-Tier Priority Archive Ranker |
| `packages/db` | PostgreSQL 16 + Prisma schema (`UUIDv7`, RLS, `pg_trgm`) + 16-Department Bilingual Master Medical Test Catalog & Abbreviations Seed |
| `apps/api` | NestJS Modular Monolith API (`MODE=edge \| cloud`) covering Auth/RBAC, SaaS Tenants, Catalog Search, Smart Re-Pricing Studio, Reception, Samples, 7-Type Results & Approvals, QR Reports, Priority Clinical Archive, Cash Shifts, Mobile Push Approvals, Hybrid Outbox Sync, and Immutable Audit Trail |
| `apps/web` | Next.js 15 Lab Operating System, Unified Control Panel & Super Admin Console (RTL Arabic / LTR English, Soft Clinical Daylight + True Dark Mode, 100% Pure SVG Icons, `Ctrl+K`, `F9`) |
| `apps/portal` | Next.js 15 Mobile-First Online Patient Results Portal & Public QR Authenticity Verifier |
| `apps/admin-mobile` | React Native (Expo) Lab Owner Mobile Admin App (Live KPIs, Instant & Bulk Re-Pricing + Rollback, One-Tap Push Approvals, Priority Archive Search, Edge Health Monitor, Emergency Staff Disable) |
| `apps/local-bridge` | Silent Local Print & Hardware Bridge (ZPL II thermal barcodes, ESC/POS receipts, Phase 3 ASTM/HL7 analyzer plugin architecture) |
| `deploy/edge` | One-click Hybrid Local Edge Docker Compose & installer script |

## Quick Start

```bash
# 1. Start PostgreSQL 16 & Redis 7
pnpm docker:up

# 2. Install, generate Prisma client, push schema & seed 16-dept Master Catalog
pnpm install
pnpm db:generate
pnpm db:push
pnpm db:seed

# 3. Run all unit & End-to-End tests
pnpm test
pnpm --filter @lims/api test:e2e

# 4. Build & start all apps
pnpm build
pnpm dev
```

### Demo Accounts (Default Tenant: `alnoor-lab`, Password: `Admin@123`)
- `owner` — Lab Director (`LAB_OWNER`)
- `superadmin` — SaaS Platform Administrator (`SUPER_ADMIN`)
- `consultant` — Clinical Pathology Consultant (`MEDICAL_DIRECTOR`)
- `chemist` — Lab Specialist (`CHEMIST`)
- `phleb` — Phlebotomist (`PHLEBOTOMIST`)
- `reception` — Reception & Cashier (`RECEPTIONIST`, 10% discount ceiling)
- `accountant` — Accountant (`ACCOUNTANT`)
