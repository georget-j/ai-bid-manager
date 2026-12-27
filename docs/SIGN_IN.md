# Signing in, guests and accounts

Supabase Auth holds the accounts and sessions. The rules below are ours.

## Ways in

- **Guest.** One press on `/login`. The server makes a hidden account with a random
  password, private to that browser. Nothing is made until someone presses it, so robots
  and link previews don't leave empty accounts. Creating an account turns the guest's
  into theirs.
- **Password.** At least 12 characters, not made from the email, and not in the
  [Have I Been Pwned](https://haveibeenpwned.com/API/v3) list of stolen ones. Only five
  characters of its hash are sent there. Older, shorter passwords still work.
- **Phone code.** Optional for firms. Anyone in `admin_users` must turn it on to open the
  pages for running the site, and gives a new code each day.
- **Recovery code.** Shown once when an account is made. It replaces a forgotten password
  or a lost phone, never both, and works once.
- **Invitation link.** The link itself puts a colleague in the firm. Their email address
  alone doesn't, because sign-up doesn't check that an address is really theirs.
  Someone who already has an account signs in with the link and is asked whether to
  leave their firm, as an account is in one firm at a time (`lib/join-firm.ts`). Only an
  owner can add, change or remove an owner.

## Emails

The site sends none for signing in, apart from a password link for people in
`admin_users`, on the sign-in page for `/posted-jobs`, `/admin` or `/sources`. Supabase's
own email service only delivers to members of the Supabase project. Once the site can
send email, confirm addresses at sign-up and offer everyone the link.

## How it is kept safe

- Session cookies are `httpOnly`, so a script on the page can't read them.
- `getAuthUser` and `middleware.ts` both hold back anyone who still owes a phone code.
- Tries are counted by place, by person and by account (`tooManyTries`). If the count
  can't be read, nobody gets in.
- Changing a password, phone codes or the recovery code asks for the password again.
  A new password signs out every other device.
- Posts from other websites are refused, signing in included.
- `anon` and `authenticated` have no rights on our tables or functions.

## Known limits

- The public key lets someone try passwords against Supabase directly, past our counts.
  Supabase limits that by address. A CAPTCHA in its settings would close it.
- All sign-ins reach Supabase from Vercel's addresses, so a very busy hour could meet
  Supabase's limit. The fix is
  [IP forwarding](https://supabase.com/docs/guides/auth/rate-limits/ip-forwarding),
  which needs a secret API key.
- Face or fingerprint sign-in (passkeys) is tied to the web address, so add it only after
  the move to the final one.
