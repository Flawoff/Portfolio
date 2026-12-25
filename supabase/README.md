# Comments backend setup

The comments feature uses Supabase Auth, Postgres, and an Edge Function. Nicknames are unique and case-insensitive. Passwords are handled by Supabase Auth; the browser never gets the service-role key. Accounts use an internal non-deliverable email address, so password resets must be performed by the site owner.

## Deploy

From the repository root, install the Supabase CLI if it is not already available, then run:

```powershell
npx supabase login
npx supabase link --project-ref fqbcirowkbwrcfhniglt
npx supabase db push --remote
npx supabase functions deploy register-user --no-verify-jwt
npx supabase functions deploy admin-reset-password
```

Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Do not put a service-role key in the website or commit one to this repository.

If `db push --remote` reports that the database connection was terminated, the direct Postgres connection is unavailable from your network. Check that the project is active and that its Network Restrictions allow your current IP. If the error persists, open the project's **Connect** dialog in Supabase, select **Session pooler**, copy its connection string, replace the password placeholder locally, and run:

```powershell
$secureUrl = Read-Host "Paste the complete Session pooler URI" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureUrl)
try {
  $env:SUPABASE_DB_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  npx supabase db push "--remote=$env:SUPABASE_DB_URL"
} finally {
  Remove-Item Env:SUPABASE_DB_URL -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
}
```

When prompted, paste the complete URI from Supabase after replacing `[YOUR-PASSWORD]` with the database password and removing the brackets. In the VS Code terminal, use `Ctrl+Shift+V` or right-click → Paste; `Ctrl+V` may enter a control character instead. The text in quotes after `Read-Host` is only a prompt label; do not replace it with the URI. Do not share or commit the connection string; it contains your database password. If you have changed the database password, update the saved link by rerunning `npx supabase link --project-ref fqbcirowkbwrcfhniglt`.

In Supabase Authentication settings, keep the Email provider enabled for password sign-in, but disable public Email sign-ups. New accounts are created only by the `register-user` function; this prevents users from claiming a nickname by calling Auth directly.

The word filter is enforced by database triggers for both nickname creation and comment posting, so direct API requests cannot bypass it. The initial list covers common English profanity in nicknames and comments, and Russian profanity in comments. Punctuation or spaces inserted between letters are normalized for matching. To add terms, insert normalized lowercase terms into `public.blocked_terms` in the SQL Editor with scope `nickname` or `comment`.

Comments support threaded replies at any depth. Replies show under their parent, use the browser's local time, and are preserved as top-level comments if the parent is deleted. Discussions are shared across public topics; signed-in users can create one topic every five minutes, and may post once every three seconds across all topics. These cooldowns are enforced by the database as well as shown in the interface. Topic creators and the site owner can close a topic, but only the owner can reopen one; creators and the owner can permanently delete a topic and its messages. The built-in General topic cannot be deleted. Owner and Guest badges reflect each comment author's role. The Owner can click a user's badge or find an account in Owner tools to assign up to three custom tags, including to their own account; these tags are shown alongside the Owner badge. Owner tools also list registered accounts and let the Owner search for an account by nickname, including accounts that have not posted a comment. Tag names can be renamed, and tag colors are shared globally and can be changed with the color picker, HEX, or RGB controls. The Owner badge label and color can also be customized without changing moderator permissions. Deleting a tag removes it from every user. The migration seeds the `QA Tester` tag for `D_aviDos` when that profile exists. On an existing deployment, run `supabase db push` to apply pending migrations before using the updated site.

## Make your account the comment moderator

Register and sign in on the website with the nickname you want to use as the owner. Then run this once in the Supabase SQL Editor, replacing the example nickname with your own:

```sql
insert into public.comment_admins (user_id)
select id
from public.profiles
where username = lower('YOUR_OWNER_NICKNAME')
on conflict do nothing;
```

Refresh the site. Only accounts in `comment_admins` can delete comments; the database enforces this even if someone bypasses the website UI. Keep your owner password safe. Since accounts have no recovery email, there is no self-service password recovery. Users who forget their password should open a support ticket on the main portfolio's Discord server.

After you are registered as the owner, the **Owner tools** panel on the comments section can reset another account's password. The reset request is authorized by the Edge Function against `comment_admins`; a browser-side check alone is not trusted. If you forget the owner password, you must regain access through the Supabase project and reset it administratively.

## Limitations

Accounts are nickname-based, not verified real-world identities. Open registration and a unique nickname prevent duplicate handles but do not prevent someone from registering a different nickname or posting abusive content. The owner can remove comments, but email-less accounts cannot self-recover their passwords.
