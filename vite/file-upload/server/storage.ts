import { Context, Effect, Layer } from "effect";
import { Files, FilesError } from "files-sdk";
import { neon } from "files-sdk/neon";

const MAX_BYTES = 10 * 1024 * 1024;
const HOUR = 60 * 60 * 1000;
const PENDING = "pending/";

// An upload address works more than once until it expires. So uploads land
// here, and `create` copies them to a key that no browser can write to.
export const pendingKey = (userId: string, id: string) =>
  `${PENDING}${userId}/${id}`;

/**
 * The private bucket `files`. Its credential can read every file, so the
 * browser only gets a URL for one file, for a short time.
 */
export class Storage extends Context.Service<
  Storage,
  {
    /** A form that uploads one file to `key`. */
    readonly signUpload: (
      key: string,
      contentType: string,
    ) => Effect.Effect<{ url: string; fields: Record<string, string> }>;
    /** Copies a file and returns its size, or `null` when there is none. */
    readonly copy: (from: string, to: string) => Effect.Effect<number | null>;
    readonly signDownload: (key: string, name: string) => Effect.Effect<string>;
    readonly remove: (keys: readonly string[]) => Effect.Effect<void>;
    /** Deletes files under `pending/` that nobody saved, up to 1,000 at a time. */
    readonly removeAbandoned: (options?: {
      /** Below `pending/`. The default is all of it. */
      readonly folder?: string;
      /** Last changed before this time. The default is an hour ago. */
      readonly before?: number;
    }) => Effect.Effect<void>;
  }
>()("app/Storage", {
  make: Effect.gen(function* () {
    // Reads the AWS_* variables of the branch.
    const bucket = yield* Effect.sync(
      () => new Files({ adapter: neon({ bucket: "files" }) }),
    );

    const remove = Effect.fn("storage.remove")((keys: readonly string[]) =>
      keys.length === 0
        ? Effect.void
        : Effect.tryPromise(async () => {
            const { errors } = await bucket.delete([...keys]);
            if (errors?.length) throw errors[0];
          }).pipe(
            // No row needs these files, so this only leaves unused ones.
            Effect.catch((error) =>
              Effect.logError("Could not delete files", keys, error),
            ),
          ),
    );

    return {
      signUpload: Effect.fn("storage.sign_upload")((key, contentType) =>
        Effect.promise(async () => {
          const target = await bucket.signedUploadUrl(key, {
            expiresIn: 120,
            contentType,
            minSize: 1,
            maxSize: MAX_BYTES,
          });
          // Only a form can limit the size. A PUT URL can't.
          if (target.method !== "POST") throw new Error("Expected a form.");
          return { url: target.url, fields: target.fields };
        }),
      ),
      copy: Effect.fn("storage.copy")((from, to) =>
        Effect.promise(async () => {
          try {
            await bucket.copy(from, to);
            const { size } = await bucket.head(to).catch(async (error) => {
              await bucket.delete(to); // No row will need it.
              throw error;
            });
            return size;
          } catch (error) {
            if (error instanceof FilesError && error.code === "NotFound") {
              return null;
            }
            throw error;
          }
        }),
      ),
      signDownload: Effect.fn("storage.sign_download")((key, name) =>
        Effect.promise(() =>
          bucket.url(key, {
            expiresIn: 60,
            // Always a download, so an uploaded HTML file never renders.
            responseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
          }),
        ),
      ),
      remove,
      removeAbandoned: Effect.fn("storage.remove_abandoned")(
        ({ folder = "", before = Date.now() - HOUR } = {}) =>
          Effect.tryPromise(() =>
            bucket.list({ prefix: `${PENDING}${folder}` }),
          ).pipe(
            Effect.map(({ items }) =>
              items.filter(
                ({ lastModified = before }) => lastModified < before,
              ),
            ),
            Effect.flatMap((old) => remove(old.map(({ key }) => key))),
            Effect.catch((error) =>
              Effect.logError("Could not list uploads", error),
            ),
          ),
      ),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
