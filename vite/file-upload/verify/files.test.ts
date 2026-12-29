import { Effect } from "effect";
import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";

import { Storage } from "@/server/storage";
import { liveRows, type Person, removePeople, signUp } from "./person";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL?.replace(
    "sslmode=require",
    "sslmode=verify-full",
  ),
});

let ana: Person;
let ben: Person;

beforeAll(async () => {
  [ana, ben] = await Promise.all([signUp("ana"), signUp("ben")]);
});
afterAll(async () => {
  for (const { id } of [ana, ben]) {
    await pool.query("delete from uploads where owner_id = $1", [id]);
  }
  await pool.end();
  await removePeople();
});

/** Uploads "hello" as this person, without a call to `create`. */
async function upload(person: Person) {
  const id = crypto.randomUUID();
  const signed = await person.send("POST", "/files/sign", {
    id,
    content_type: "text/plain",
  });
  const { url, fields } = await signed.json();
  const form = new FormData();
  for (const [name, value] of Object.entries<string>(fields)) {
    form.append(name, value);
  }
  form.append("file", new Blob(["hello"], { type: "text/plain" }));
  expect((await fetch(url, { method: "POST", body: form })).ok).toBe(true);
  return { id, name: "hello.txt" };
}

test("a file is only visible to its owner", async () => {
  const file = await upload(ana);
  const path = `/files/${file.id}`;
  // Ben knows the ID, but the upload is not his.
  expect((await ben.send("POST", "/files", file)).status).toBe(404);
  expect((await ana.send("POST", "/files", file)).status).toBe(200);
  // Sent again, as after a lost answer. It saves no second row.
  expect((await ana.send("POST", "/files", file)).status).toBe(404);

  expect(await liveRows(ana, "/files/live")).toMatchObject([file]);
  expect(await liveRows(ben, "/files/live")).toEqual([]);

  expect((await ben.send("GET", path)).status).toBe(404);
  const response = await ana.send("GET", path);
  const stored = await fetch(response.headers.get("location") ?? "");
  expect(await stored.text()).toBe("hello");
  expect(stored.headers.get("content-disposition")).toContain("attachment");

  expect((await ben.send("DELETE", path)).status).toBe(404);
  expect((await ana.send("GET", path)).status).toBe(302);
  await ana.send("DELETE", path);
  expect((await ana.send("GET", path)).status).toBe(404);
});

test("an upload survives a failure to save it", async () => {
  const file = await upload(ana);
  const saved = async () => {
    const files = new Files({ adapter: neon({ bucket: "files" }) });
    return (await files.list({ prefix: `${ana.id}/` })).items.length;
  };
  // Postgres refuses this character, after the file was copied.
  const broken = { ...file, name: "a\0b" };
  expect((await ana.send("POST", "/files", broken)).status).toBe(500);
  expect(await saved()).toBe(0);
  expect((await ana.send("POST", "/files", file)).status).toBe(200);
  expect(await saved()).toBe(1);
  await ana.send("DELETE", `/files/${file.id}`);
});

test("an upload that nobody saved is deleted after a while", async () => {
  const file = await upload(ana);
  const clean = (before?: number) =>
    Effect.gen(function* () {
      const storage = yield* Storage;
      // Only Ana's uploads, because the branch can be in use.
      yield* storage.removeAbandoned({ folder: `${ana.id}/`, before });
    }).pipe(Effect.provide(Storage.layer), Effect.runPromise);
  await clean();
  expect((await ana.send("POST", "/files", file)).status).toBe(200);
  await ana.send("DELETE", `/files/${file.id}`);

  const abandoned = await upload(ana);
  await clean(Date.now() + 60_000); // As if it were later.
  expect((await ana.send("POST", "/files", abandoned)).status).toBe(404);
});

test("nobody can upload more than their share of a day", async () => {
  await pool.query(
    "insert into uploads values ($1, current_date, 20) on conflict (owner_id, day) do update set count = 20",
    [ben.id],
  );
  const response = await ben.send("POST", "/files/sign", {
    id: crypto.randomUUID(),
    content_type: "text/plain",
  });
  expect(response.status).toBe(429);
});
