import {
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const files = pgTable(
  "files",
  {
    id: uuid().primaryKey(),
    /** The ID of the signed-in user. */
    owner_id: text().notNull(),
    name: text().notNull(),
    size: integer().notNull(),
    /** Where the file is in the bucket. */
    key: text().notNull(),
    created_at: timestamp({ withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [index().on(table.owner_id)],
);

/** How many files someone uploaded on a day, for the limit in server/files.ts. */
export const uploads = pgTable(
  "uploads",
  {
    owner_id: text().notNull(),
    day: date({ mode: "string" }).notNull(),
    count: integer().notNull().default(1),
  },
  (table) => [primaryKey({ columns: [table.owner_id, table.day] })],
);
