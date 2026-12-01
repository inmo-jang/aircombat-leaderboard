import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const leagueSnapshots = sqliteTable("league_snapshots", {
  leagueId: text("league_id").primaryKey(),
  revision: integer("revision").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  payload: text("payload").notNull(),
});
