import postgres from "postgres";

declare global {
  var __sql: postgres.Sql | undefined;
}

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return postgres(url, {
    // Supabase/Neon transaction poolers don't support prepared statements.
    prepare: false,
    max: process.env.NODE_ENV === "production" ? 5 : 10,
    idle_timeout: 20,
    // Keep `date` columns as 'YYYY-MM-DD' strings; JS Dates would shift them by timezone.
    types: {
      date: {
        to: 1082,
        from: [1082],
        serialize: (x: string) => x,
        parse: (x: string) => x,
      },
    },
  });
}

/** Lazily-created singleton so `next build` doesn't need a database. */
export function db(): postgres.Sql {
  globalThis.__sql ??= connect();
  return globalThis.__sql;
}
