import { useState } from "react";
import { Button } from "@/ui/atoms/button/button";
import { Input } from "@/ui/atoms/input/input";
import type { Connection, ConnectionInput, DatabaseServices, RecipeInfo, Tag } from "../services";
import { Empty, Field, Select } from "./shared";

interface Props {
  services: DatabaseServices;
  connections: Connection[];
  recipes: RecipeInfo[];
  act(work: Promise<unknown>, done?: string): void;
}

export function Connections({ services, connections, recipes, act }: Props) {
  const [editing, setEditing] = useState<ConnectionInput | null>(null);
  if (editing) {
    const recipe = recipes.find((r) => r.id === editing.recipe);
    const patch = (changes: Partial<ConnectionInput>) => setEditing({ ...editing, ...changes });
    return (
      <form
        className="flex max-w-md flex-col gap-4 px-7 py-5"
        onSubmit={(event) => {
          event.preventDefault();
          act(services.saveConnection(editing).then(() => setEditing(null)));
        }}
      >
        <Field label="Name">
          <Input value={editing.name} onValueChange={(name) => patch({ name })} placeholder="my-app dev" required />
        </Field>
        <Select label="Database type" value={editing.recipe} disabled={editing.id !== null} onChange={(e) => patch({ recipe: e.target.value, fields: {} })}>
          {recipes.filter((r) => !r.error).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
        <Select label="Environment" value={editing.tag} onChange={(e) => patch({ tag: e.target.value as Tag })}>
          <option value="local">local</option>
          <option value="dev">dev</option>
          <option value="prod">prod (devkit will never restore into it)</option>
        </Select>
        {recipe?.fields.map((field) => (
          <Field key={field.key} label={field.label}>
            <Input
              type={field.secret ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
              value={editing.fields[field.key] ?? ""}
              placeholder={field.secret && editing.id ? "Saved. Leave empty to keep it." : field.default}
              onValueChange={(value) => patch({ fields: { ...editing.fields, [field.key]: value } })}
            />
          </Field>
        ))}
        <div className="flex gap-2">
          <Button type="submit" size="sm">Save connection</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
        </div>
      </form>
    );
  }
  const first = recipes.find((r) => !r.error);
  return (
    <>
      <div className="px-7 py-3">
        <Button size="sm" variant="secondary" disabled={!first} onClick={() => first && setEditing({ id: null, name: "", recipe: first.id, tag: "local", fields: {} })}>
          New connection
        </Button>
      </div>
      {connections.length === 0 ? <Empty>No connections yet. Add a database once and reuse it for backups and copies.</Empty> : null}
      <ul>
        {connections.map((c) => (
          <li key={c.id} className="flex items-center gap-3 border-t border-rule px-7 py-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{c.name}</div>
              <div className="text-xs text-ink-muted">{recipes.find((r) => r.id === c.recipe)?.name ?? c.recipe}</div>
            </div>
            <span className={`rounded-tag border px-2 py-0.5 text-xs ${c.tag === "prod" ? "border-error text-error" : "border-rule text-ink-muted"}`}>{c.tag}</span>
            <Button size="sm" variant="secondary" onClick={() => act(services.testConnection(c.id), `${c.name} is reachable`)}>Test</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing({ ...c })}>Edit</Button>
            <Button size="sm" variant="ghost" onClick={() => act(services.deleteConnection(c.id))}>Delete</Button>
          </li>
        ))}
      </ul>
    </>
  );
}
