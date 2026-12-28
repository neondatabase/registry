import { parseTriggerDelivery } from "@neon/functions/triggers";
import { type SQL, sql } from "drizzle-orm";
import { Config, Data, Effect, ManagedRuntime, Redacted } from "effect";

import { Database } from "@/server/db";

/** The lines of the report. Each query returns one row with a `count`. */
const lines: { title: string; query: (start: Date, end: Date) => SQL }[] = [
  {
    title: "Sign-ups",
    query: (start, end) =>
      sql`select count(*)::int as count from neon_auth."user" where "createdAt" >= ${start} and "createdAt" < ${end}`,
  },
  {
    title: "Sign-ins",
    query: (start, end) =>
      sql`select count(*)::int as count from neon_auth.session where "createdAt" >= ${start} and "createdAt" < ${end}`,
  },
];

const DAY = 24 * 60 * 60 * 1000;

class NotSent extends Data.TaggedError("NotSent")<{
  readonly message: string;
  readonly cause?: unknown;
}> {}

const variable = (name: string) =>
  Config.Redacted(name).pipe(Config.withDefault(Redacted.make("")));

const channels = Config.all({
  slack: variable("SLACK_WEBHOOK_URL"),
  resend: variable("RESEND_API_KEY"),
  to: Config.String("REPORT_EMAIL_TO").pipe(Config.withDefault("")),
  from: Config.String("REPORT_FROM_EMAIL").pipe(Config.withDefault("")),
});

/** Sends JSON. An error never has the address, which is a secret for Slack. */
const post = Effect.fn("report.post")(function* (
  service: string,
  url: Redacted.Redacted,
  body: unknown,
  headers: Record<string, string> = {},
) {
  const response = yield* Effect.tryPromise({
    try: () =>
      fetch(Redacted.value(url), {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      }),
    catch: (cause) =>
      new NotSent({ message: `${service} did not answer`, cause }),
  });
  if (!response.ok) {
    return yield* new NotSent({
      message: `${service} answered ${response.status}`,
    });
  }
});

/** Sends the report of the 24 hours before `end`, and returns where it went. */
const sendReport = Effect.fn("report.send")(function* (end: Date) {
  const { slack, resend, to, from } = yield* channels;
  const email = Redacted.value(resend) !== "" && to !== "" && from !== "";
  const chat = Redacted.value(slack) !== "";
  if (!email && !chat) {
    return yield* new NotSent({
      message:
        "Set SLACK_WEBHOOK_URL, or RESEND_API_KEY, REPORT_EMAIL_TO and REPORT_FROM_EMAIL, and deploy again",
    });
  }

  const database = yield* Database;
  const start = new Date(end.getTime() - DAY);
  const counts = yield* Effect.forEach(lines, ({ title, query }) =>
    Effect.map(
      database.query((db) => db.execute<{ count: number }>(query(start, end))),
      ({ rows }) => `${title}: ${rows[0]?.count}`,
    ),
  );
  const subject = `Daily report, ${end.toISOString().slice(0, 10)}`;

  // Neon sends a delivery again when this one fails. Resend drops the second
  // email with the same key, but Slack posts twice, so Slack comes last.
  if (email) {
    yield* post(
      "Resend",
      Redacted.make("https://api.resend.com/emails"),
      {
        from,
        to: to.split(",").map((address) => address.trim()),
        subject,
        text: counts.join("\n"),
      },
      {
        authorization: `Bearer ${Redacted.value(resend)}`,
        "idempotency-key": `${process.env.NEON_BRANCH_ID}-${end.toISOString()}`,
      },
    );
  }
  if (chat) yield* post("Slack", slack, { text: [subject, ...counts].join("\n") });
  return [...(email ? ["email"] : []), ...(chat ? ["slack"] : [])];
});

const runtime = ManagedRuntime.make(Database.layer);

// A Function has a public URL. `parseTriggerDelivery` checks a header that
// only Neon can set, so nobody else can start a report.
export default async function report(request: Request): Promise<Response> {
  const delivery = await parseTriggerDelivery(request);
  if (!delivery.ok) return new Response(delivery.error, { status: 401 });
  if (delivery.invocation.type !== "schedule") {
    return new Response("Expected a schedule", { status: 400 });
  }
  const end = new Date(delivery.invocation.data.scheduledAt);
  return Response.json({ sent: await runtime.runPromise(sendReport(end)) });
}
