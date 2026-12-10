import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  content: text("content").notNull(),
  kind: text("kind", { enum: ["scratch", "library", "file"] }).notNull(),
  sourcePath: text("source_path"),
  baseHash: text("base_hash"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const workspaceState = sqliteTable("workspace_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const recentFiles = sqliteTable("recent_files", {
  path: text("path").primaryKey(),
  openedAt: integer("opened_at").notNull(),
});
