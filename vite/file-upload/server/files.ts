import { CurrentUser } from "@neon/auth/effect";
import { and, DrizzleQueryError, eq, lt, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/pg-core";
import { Effect } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder, HttpApiError } from "effect/http-api";
import { DatabaseError } from "pg";

import { api } from "@/shared/api";
import { UploadLimit } from "@/shared/files";
import { Database, txid } from "./db";
import { files, uploads } from "./db/files";
import { Realtime } from "./realtime";
import { pendingKey, Storage } from "./storage";

export const liveFiles = (userId: string) =>
  new QueryBuilder()
    .select({
      id: files.id,
      name: files.name,
      size: files.size,
      created_at: files.created_at,
    })
    .from(files)
    .where(eq(files.owner_id, userId));

const UPLOADS_PER_DAY = 20;

export const fileHandlers = HttpApiBuilder.group(
  api,
  "files",
  Effect.fnUntraced(function* (handlers) {
    const database = yield* Database;
    const realtime = yield* Realtime;
    const storage = yield* Storage;

    return handlers
      .handle(
        "live",
        Effect.fn("files.live")(function* () {
          const user = yield* CurrentUser;
          return yield* realtime.seal(liveFiles(user.id));
        }),
      )
      .handle(
        "sign",
        Effect.fn("files.sign")(function* ({ payload }) {
          const user = yield* CurrentUser;
          // One statement, so two requests at once can't both take the last one.
          const [counted] = yield* database.query((db) =>
            db
              .insert(uploads)
              .values({ owner_id: user.id, day: sql`current_date` })
              .onConflictDoUpdate({
                target: [uploads.owner_id, uploads.day],
                set: { count: sql`${uploads.count} + 1` },
                setWhere: lt(uploads.count, UPLOADS_PER_DAY),
              })
              .returning({ count: uploads.count }),
          );
          if (!counted) {
            return yield* new UploadLimit({
              message: "You've reached your upload limit for today.",
            });
          }
          // Here, so it needs no schedule.
          yield* storage.removeAbandoned();
          const key = pendingKey(user.id, payload.id);
          return yield* storage.signUpload(key, payload.content_type);
        }),
      )
      .handle(
        "create",
        Effect.fn("files.create")(function* ({ payload }) {
          const user = yield* CurrentUser;
          const key = `${user.id}/${crypto.randomUUID()}`;
          const pending = pendingKey(user.id, payload.id);
          const size = yield* storage.copy(pending, key);
          if (size === null) return yield* new HttpApiError.NotFound();
          const [row] = yield* database
            .query((db) =>
              db
                .insert(files)
                .values({ ...payload, key, size, owner_id: user.id })
                .onConflictDoNothing()
                .returning({ txid }),
            )
            .pipe(
              Effect.tapDefect((error) =>
                isRefused(error) ? storage.remove([key]) : Effect.void,
              ),
            );
          // Only now, so a request that failed can be sent again.
          yield* storage.remove([row ? pending : key]);
          return row ?? (yield* new HttpApiError.Conflict());
        }),
        // Finishes even if the browser leaves after the file was copied.
        { uninterruptible: true },
      )
      .handle(
        "download",
        Effect.fn("files.download")(function* ({ params }) {
          const user = yield* CurrentUser;
          const [file] = yield* database.query((db) =>
            db
              .select({ key: files.key, name: files.name })
              .from(files)
              .where(and(eq(files.id, params.id), eq(files.owner_id, user.id))),
          );
          if (!file) return yield* new HttpApiError.NotFound();
          return HttpServerResponse.redirect(
            yield* storage.signDownload(file.key, file.name),
            { headers: { "cache-control": "private, no-store" } },
          );
        }),
      )
      .handle(
        "remove",
        Effect.fn("files.remove")(function* ({ params }) {
          const user = yield* CurrentUser;
          const [row] = yield* database.query((db) =>
            db
              .delete(files)
              .where(and(eq(files.id, params.id), eq(files.owner_id, user.id)))
              .returning({ key: files.key, txid }),
          );
          if (!row) return yield* new HttpApiError.NotFound();
          yield* storage.remove([row.key]);
          return { txid: row.txid };
        }),
        // Deletes the file even if the browser leaves after the row is gone.
        { uninterruptible: true },
      );
  }),
);

/**
 * Postgres refused the values, so the row was not saved. Other errors leave that
 * open, such as a connection that was lost while it saved the row.
 */
const isRefused = (error: unknown) =>
  error instanceof DrizzleQueryError &&
  error.cause instanceof DatabaseError &&
  /^2[23]/.test(error.cause.code ?? ""); // Invalid data or a broken constraint.
