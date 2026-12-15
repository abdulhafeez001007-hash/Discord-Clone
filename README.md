# Aether — Communication Platform

A production-ready, Discord-inspired real-time communication platform built from scratch for persistent VPS hosting (GoDaddy Ubuntu VPS + Nginx + PM2 + Let's Encrypt), Supabase (PostgreSQL, Auth, Storage), Socket.IO, and LiveKit WebRTC.

## Architecture Overview

- **`apps/web`** (`@aether/web`): Next.js (App Router) + React + TypeScript + Tailwind CSS + shadcn/ui frontend. Designed to run as a persistent Node.js server behind Nginx (not Vercel-serverless dependent).
- **`apps/api`** (`@aether/api`): Persistent Node.js + Express.js + Socket.IO + TypeScript backend. Handles REST APIs, Zod validation, permission enforcement, rate limiting, Socket.IO real-time messaging/presence, and secure LiveKit room token generation.
- **`packages/shared`** (`@aether/shared`): Shared TypeScript types, Zod schemas, and permission bitmask utilities consumed by both frontend and backend.
- **`deploy/`**: GoDaddy VPS deployment configurations (PM2, Nginx, SSL, firewall, and WebRTC/LiveKit networking docs).

## ORM Choice: Drizzle ORM

We chose **Drizzle ORM** (`drizzle-orm` + `drizzle-kit` + `postgres`) over Prisma because:
1. **Zero binary engine overhead**: Runs as pure TypeScript/JavaScript inside our persistent Node.js/PM2 backend on Ubuntu VPS with minimal memory footprint.
2. **PostgreSQL & Supabase native**: Cleanly supports PostgreSQL enums, composite/partial indexes, bitwise permission columns, and Supabase Row Level Security (RLS) policies alongside SQL migrations.
3. **Full TypeScript inference**: Schema definitions and queries stay strictly typed without codegen drift.

## Quick Start (Local Development)

1. Install dependencies from the repository root:
   ```bash
   npm install
   ```
2. Copy environment templates (configured in Phase 2+):
   - `apps/api/.env.example` -> `apps/api/.env`
   - `apps/web/.env.example` -> `apps/web/.env.local`
3. Build shared package and run development servers:
   ```bash
   npm run build --workspace=@aether/shared
   npm run dev
   ```
