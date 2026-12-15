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

export const notes = sqliteTable("notes", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** The editor's block document as JSON. */
  content: text("content").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const noteVersions = sqliteTable("note_versions", {
  id: text("id").primaryKey(),
  noteId: text("note_id").notNull(),
  message: text("message").notNull(),
  name: text("name").notNull(),
  content: text("content").notNull(),
  createdAt: integer("created_at").notNull(),
});
