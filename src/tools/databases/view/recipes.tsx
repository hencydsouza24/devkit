import { useState } from "react";
import { Button } from "@/ui/atoms/button/button";
import { Input } from "@/ui/atoms/input/input";
import { Textarea } from "@/ui/atoms/textarea/textarea";
import type { DatabaseServices, RecipeInfo } from "../services";
import { Field } from "./shared";

const TEMPLATE = `name: My database
tools:
  - { bin: mydump, install: brew install mydb }
fields:
  - { key: host, label: Host, default: localhost }
  - { key: password, label: Password, secret: true }
artifact: "{{unit}}.dump"
drop: [--clean]
ops:
  test:
    run: [mydb, ping, "--host={{host}}"]
    env: { MYDB_PASSWORD: "{{password}}" }
  list:
    run: [mydb, list, "--host={{host}}"]
    env: { MYDB_PASSWORD: "{{password}}" }
  backup:
    run: [mydump, "--host={{host}}", "--out={{dir}}/{{unit}}.dump", "{{unit}}"]
    env: { MYDB_PASSWORD: "{{password}}" }
  restore:
    run: [myrestore, "--host={{host}}", "{{drop}}", "{{dir}}/{{unit}}.dump"]
    env: { MYDB_PASSWORD: "{{password}}" }
`;

interface Props {
  services: DatabaseServices;
  recipes: RecipeInfo[];
  act(work: Promise<unknown>, done?: string): void;
}

export function Recipes({ services, recipes, act }: Props) {
  const [editing, setEditing] = useState<{ id: string; yaml: string; isNew: boolean; readOnly: boolean } | null>(null);
  if (editing) {
    return (
      <form
        className="flex min-h-0 flex-1 flex-col gap-4 px-7 py-5"
        onSubmit={(event) => {
          event.preventDefault();
          act(services.saveRecipe(editing.id, editing.yaml).then(() => setEditing(null)));
        }}
      >
        {editing.isNew ? (
          <Field label="Recipe id">
            <Input value={editing.id} onValueChange={(id) => setEditing({ ...editing, id })} placeholder="clickhouse" spellCheck={false} required />
          </Field>
        ) : null}
        <div className="flex min-h-48 flex-1 rounded-control border border-rule bg-panel">
          <Textarea aria-label="Recipe YAML" value={editing.yaml} readOnly={editing.readOnly} spellCheck={false} onChange={(e) => setEditing({ ...editing, yaml: e.target.value })} />
        </div>
        <div className="flex gap-2">
          {editing.readOnly ? null : <Button type="submit" size="sm">Save recipe</Button>}
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>{editing.readOnly ? "Close" : "Cancel"}</Button>
        </div>
      </form>
    );
  }
  return (
    <>
      <div className="flex gap-2 px-7 py-3">
        <Button size="sm" variant="secondary" onClick={() => setEditing({ id: "", yaml: TEMPLATE, isNew: true, readOnly: false })}>New recipe</Button>
        <Button size="sm" variant="ghost" onClick={() => act(services.importRecipe())}>Import</Button>
      </div>
      <ul>
        {recipes.map((recipe) => (
          <li key={recipe.id} className="border-t border-rule px-7 py-3">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{recipe.name}</div>
                <div className="text-xs text-ink-muted">{recipe.bundled ? "Built in" : "Yours"}</div>
              </div>
              {!recipe.approved && !recipe.error ? (
                <Button size="sm" variant="secondary" onClick={() => act(services.approveRecipe(recipe.id))}>Review and allow</Button>
              ) : null}
              {recipe.bundled ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setEditing({ id: recipe.id, yaml: recipe.yaml, isNew: false, readOnly: true })}>View</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing({ id: `${recipe.id}-copy`, yaml: recipe.yaml, isNew: true, readOnly: false })}>Duplicate</Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setEditing({ id: recipe.id, yaml: recipe.yaml, isNew: false, readOnly: false })}>Edit</Button>
                  <Button size="sm" variant="ghost" onClick={() => act(services.deleteRecipe(recipe.id))}>Delete</Button>
                </>
              )}
              <Button size="sm" variant="ghost" onClick={() => act(services.exportRecipe(recipe.id))}>Export</Button>
            </div>
            {recipe.error ? <p className="mt-1 text-xs text-error">{recipe.error}</p> : null}
            {recipe.missingTools.map((tool) => (
              <p key={tool.bin} className="mt-1 select-text text-xs text-error">
                {tool.bin} is not installed. Install it with: <code className="font-mono">{tool.install}</code>
              </p>
            ))}
          </li>
        ))}
      </ul>
    </>
  );
}
