// Runs before `next build`. On a production deploy, waits until the live database
// has the newest migration in supabase/migrations, which Supabase applies on the
// same push to main. If it never arrives, the build fails and the current site
// stays up. See docs/DATABASE_CHANGES.md.
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const WAIT_MS = Number(process.env.DATABASE_WAIT_MS ?? 10 * 60_000);
const RETRY_MS = Number(process.env.DATABASE_RETRY_MS ?? 10_000);

const dir = fileURLToPath(new URL("../supabase/migrations", import.meta.url));

async function main() {
  if (process.env.VERCEL_ENV !== "production") return;

  const wanted = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => name.split("_")[0])
    .sort()
    .at(-1);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const deadline = Date.now() + WAIT_MS;

  for (;;) {
    let state;
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/latest_migration`,
        {
          method: "POST",
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: "{}",
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (res.status === 404) {
        // Only before the first automatic run, which creates the function.
        console.warn("Database: can't tell which migrations it has. Not waiting.");
        return;
      }
      if (res.ok) {
        const latest = await res.json();
        if (latest >= wanted) {
          console.log(`Database: up to date (${latest}).`);
          return;
        }
        state = `it is at ${latest}`;
      } else {
        state = `it answered HTTP ${res.status}`;
      }
    } catch (error) {
      state = error instanceof Error ? error.message : String(error);
    }

    if (Date.now() + RETRY_MS > deadline) {
      console.error(
        `Database: migration ${wanted} hasn't been applied (${state}). ` +
          "Stopping, so the current site stays up. Check the run in Supabase, " +
          "then redeploy.",
      );
      process.exit(1);
    }
    console.log(`Database: waiting for migration ${wanted} (${state}).`);
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
}

await main();
