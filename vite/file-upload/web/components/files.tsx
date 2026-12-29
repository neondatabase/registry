import { CallError, functionUrl } from "@neon/vite/client";
import { type Transaction, useLiveQuery } from "@tanstack/react-db";
import { Paperclip, Trash2 } from "lucide-react";
import { type ChangeEvent, useState } from "react";

import type { FilesCollection } from "@/web/collections/files";
import { Button } from "@/web/components/ui/button";

/** The files of the signed-in user, with upload, download and delete. */
export function Files({ files }: { readonly files: FilesCollection }) {
  const [notice, setNotice] = useState<string>();
  const { data, status, isSyncError } = useLiveQuery({
    query: (q) =>
      q.from({ file: files }).orderBy(({ file }) => file.created_at),
  });

  function save(change: Transaction) {
    setNotice(undefined);
    change.when("settled").catch((error: unknown) => {
      const refused = error instanceof CallError;
      if (refused && error.status === 429) {
        setNotice("You've reached your upload limit for today.");
      } else if (!refused && error instanceof Error) {
        setNotice(error.message); // Such as a file that is too large.
      } else {
        setNotice("Could not save. Please try again.");
      }
    });
  }

  function upload(event: ChangeEvent<HTMLInputElement>) {
    for (const file of event.currentTarget.files ?? []) {
      const row = {
        id: crypto.randomUUID(),
        name: file.name.slice(-200).trim() || "File",
        size: file.size,
        created_at: new Date().toISOString(),
      };
      save(files.insert(row, { metadata: { file } }));
    }
    event.currentTarget.value = "";
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight">Files</h2>
      {notice && (
        <p role="alert" className="text-sm text-destructive">
          {notice}
        </p>
      )}
      {status === "loading" && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading your files
        </p>
      )}
      {(status === "error" || isSyncError) && (
        <p role="alert" className="text-sm text-destructive">
          Live updates are interrupted. If this stays, reload the page.
        </p>
      )}
      <ul className="divide-y rounded-lg border bg-card empty:hidden">
        {data.map((file) => (
          <li
            key={file.id}
            className="flex items-center gap-3 py-1.5 pr-1.5 pl-3 text-sm"
          >
            {file.$hasPendingWrites ? (
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                Uploading {file.name}
              </span>
            ) : (
              <a
                href={`${functionUrl("api")}/api/files/${file.id}`}
                className="min-w-0 flex-1 truncate underline-offset-4 hover:underline"
              >
                {file.name}
              </a>
            )}
            <span className="text-xs text-muted-foreground tabular-nums">
              {Math.max(1, Math.round(file.size / 1024))} KB
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${file.name}`}
              disabled={file.$hasPendingWrites}
              onClick={() => save(files.delete(file.id))}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium focus-within:ring-3 focus-within:ring-ring/50 hover:bg-muted">
        <Paperclip className="size-4" />
        Upload files
        <input type="file" multiple className="sr-only" onChange={upload} />
      </label>
    </section>
  );
}
