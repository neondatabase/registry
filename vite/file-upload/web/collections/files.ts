import type { RealtimeClient } from "@neon/realtime/client";
import { realtimeCollectionOptions } from "@neon/realtime-tanstack";
import type { UserClient } from "@neon/vite/client";
import { createCollection } from "@tanstack/react-db";

import type { FileRow } from "@/shared/files";
import { inOrder, liveQuery, synced } from "@/web/lib/sync";

export type FilesCollection = Awaited<ReturnType<typeof createFiles>>;

/** Add a file with `files.insert(row, { metadata: { file } })`. */
export async function createFiles(
  realtime: RealtimeClient,
  { call }: UserClient,
  reconnect: () => Promise<void>,
) {
  /** Sends the file straight to the bucket. It never passes through the API. */
  async function upload(id: string, file: File) {
    // Without parameters, such as `;charset=utf-8`.
    const content_type =
      file.type.split(";")[0]?.trim() || "application/octet-stream";
    const { url, fields } = await call("files.sign", {
      payload: { id, content_type },
    });
    const form = new FormData();
    for (const [name, value] of Object.entries(fields))
      form.append(name, value);
    form.append("file", file);
    const response = await fetch(url, { method: "POST", body: form });
    if (!response.ok) {
      throw new Error("Could not upload. Files can be up to 10 MB.");
    }
  }

  return createCollection(
    realtimeCollectionOptions({
      client: realtime,
      ...(await liveQuery<FileRow>(() => call("files.live"), reconnect)),
      getKey: (file) => file.id,
      onInsert: async ({ transaction, collection }) => {
        await Promise.all(
          transaction.mutations.map((mutation) => {
            const { modified: payload, metadata } = mutation;
            const send = async () => {
              if (!hasFile(metadata)) {
                throw new Error("Pass the file as metadata.");
              }
              await upload(payload.id, metadata.file);
              return call("files.create", { payload });
            };
            // Five minutes, for 10 MB on a slow connection.
            const request = inOrder([mutation], send, 5 * 60_000);
            return synced(collection, request);
          }),
        );
      },
      onDelete: async ({ transaction, collection }) => {
        await Promise.all(
          transaction.mutations.map((mutation) => {
            const params = { id: mutation.original.id };
            const send = () => call("files.remove", { params });
            return synced(collection, inOrder([mutation], send));
          }),
        );
      },
    }),
  );
}

const hasFile = (metadata: unknown): metadata is { file: File } =>
  typeof metadata === "object" &&
  metadata !== null &&
  "file" in metadata &&
  metadata.file instanceof File;
