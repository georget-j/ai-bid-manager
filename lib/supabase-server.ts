import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { SESSION_COOKIE, owesCode, readProof, type Proof } from "./session";

export async function getServerSupabase() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: SESSION_COOKIE,
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cookiesToSet) => {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // A page can't set cookies. The middleware has already renewed them.
          }
        },
      },
    },
  );
}

/**
 * Who holds this session and what it proves, even if they still owe a phone
 * code. Only the sign-in routes need this. Everything else uses `getAuthUser`.
 */
export async function getSignIn(): Promise<{
  user: User;
  proof: Proof;
} | null> {
  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return { user, proof: readProof(session?.access_token) };
}

/** The signed-in user, or null until they have given every proof they owe. */
export async function getAuthUser(): Promise<User | null> {
  const signIn = await getSignIn();
  return signIn && !owesCode(signIn.user, signIn.proof) ? signIn.user : null;
}
