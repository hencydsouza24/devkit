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

export const compares = sqliteTable("compares", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  leftText: text("left_text").notNull(),
  rightText: text("right_text").notNull(),
  leftLabel: text("left_label").notNull(),
  rightLabel: text("right_label").notNull(),
  view: text("view", { enum: ["text", "json"] }).notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const recentFiles = sqliteTable("recent_files", {
  path: text("path").primaryKey(),
  openedAt: integer("opened_at").notNull(),
});
