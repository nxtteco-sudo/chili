# Kebun Cili — Farm Log

Dashboard (installable PWA) and Telegram bot for the chili farm log, built around dad's system:
**Main Supplies** (Racun Serangga, Foliar, Baja Tambahan, Baja AB) and **5 Records**
(Stock AB, daily drip, polybag morning/evening, Racun + Foliar, problems with photo + solution).
Send "hi" to the bot for the two buttons. See [PROJECT.md](PROJECT.md) §5–6.

## Run locally

1. Create `.env.local` with:
   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...   # secret, server-only
   ```
2. In Supabase → SQL Editor, run every file in `supabase/migrations/` in order (0001 … 0007).
   All are safe to re-run; newer projects need 0002 or every table says "permission denied".
3. Supabase → Authentication: turn off "Allow new users to sign up", add users (auto-confirm),
   then add each to the member list:
   ```sql
   insert into public.farm_members (user_id, name, role)
   select id, 'Name', 'admin' from auth.users where email = 'you@example.com';
   ```
4. `pnpm install && pnpm dev` and log in at http://localhost:3000. The farm starts empty.

## Where things are

- `src/lib/data.ts`: every read the pages use
- `src/app/actions.ts`: every save/delete (server actions)
- `src/lib/db.ts`: Supabase reads/writes and photo storage; `src/lib/auth.ts` + `src/proxy.ts`: login
- `src/lib/stock.ts`: stock left (Baja AB per side, A and B)
- `src/lib/bot/`: Telegram bot (`bot.ts`), its question flows (`flows.ts`) and database access (`store.ts`)
- `src/lib/ai/parse.ts`: reads typed Telegram messages into records
- `src/app/api/photos`, `src/app/photos/[id]`: photo upload and serving (private bucket, members only)
- `src/app/export/*`: CSV downloads for Excel
- `src/app/sw.js` + `src/lib/service-worker.ts`, `src/app/manifest.ts`, `src/app/icon.tsx`: PWA install + offline page
