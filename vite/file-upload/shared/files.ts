import { ErrorReporter, Schema } from "effect";
import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api";

import type { liveFiles } from "@/server/files";
import { Id, LiveQuery, text, Written } from "./schemas";

export type FileRow = ReturnType<typeof liveFiles>["_"]["result"][number];

/** Such as `image/png`. It becomes a header of the upload. */
const ContentType = Schema.String.check(
  Schema.isPattern(/^[\w.+-]+\/[\w.+-]+$/),
  Schema.isMaxLength(200),
);

export class UploadLimit extends Schema.TaggedError<UploadLimit>()(
  "UploadLimit",
  { message: Schema.String },
  { httpApiStatus: 429 },
) {
  readonly [ErrorReporter.ignore] = true; // An answer, not a failure.
}

/** The endpoints for files. Add this group to `api` in shared/api.ts. */
export const files = HttpApiGroup.make("files").add(
  HttpApiEndpoint.post("live", "/files/live", { success: LiveQuery }),
  /** Where the browser sends a file, before it calls `create`. */
  HttpApiEndpoint.post("sign", "/files/sign", {
    payload: Schema.Struct({ id: Id, content_type: ContentType }),
    success: Schema.Struct({
      url: Schema.String,
      fields: Schema.Record(Schema.String, Schema.String),
    }),
    error: UploadLimit,
  }),
  HttpApiEndpoint.post("create", "/files", {
    payload: Schema.Struct({ id: Id, name: text(200) }),
    success: Written,
    error: [HttpApiError.NotFound, HttpApiError.Conflict],
  }),
  /** Redirects to the file. */
  HttpApiEndpoint.get("download", "/files/:id", {
    params: { id: Id },
    error: HttpApiError.NotFound,
  }),
  HttpApiEndpoint.delete("remove", "/files/:id", {
    params: { id: Id },
    success: Written,
    error: HttpApiError.NotFound,
  }),
);
