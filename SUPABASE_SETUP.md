# Supabase setup — Gift Draw Data

This is the database foundation for the shared/realtime migration. The production `main` branch is not changed.

## Setup
1. Open Supabase Dashboard → SQL Editor.
2. Run `supabase/schema.sql`.
3. In Authentication → Users, create the single administrator account.
4. Copy the new user's UUID and run:
   ```sql
   insert into public.app_admins(user_id) values ('ADMIN_AUTH_USER_UUID');
   ```
5. Keep the original browser's localStorage untouched and export a CSV/JSON backup before any migration.

## Security and current scope
- Browser configuration contains only the project URL and Publishable Key. Never add a Secret or service_role key.
- RLS permits public reads and protects direct writes for admin accounts.
- Public registration calls the atomic `register_participant` RPC.
- Central drawing and reset use admin-only transactional RPCs.
- Shared tables are added to Supabase Realtime.

## Remaining application integration
The existing app still needs its data-access layer, login/admin UI, Realtime refresh/subscription, gift-exchange RPC workflow, participant-draw RPC workflow, and CSV/JSON migration path connected and regression-tested. Do not switch the live site to this branch until those steps pass.
