import preview from "../../.storybook/preview";
import { categories, type Category } from "./category";

const surfaces = [
  ["paper", "bg-paper"],
  ["panel", "bg-panel"],
  ["rule", "bg-rule"],
  ["dot", "bg-dot"],
  ["ink", "bg-ink"],
  ["ink-muted", "bg-ink-muted"],
  ["rail", "bg-rail"],
  ["error", "bg-error"],
  ["ok", "bg-ok"],
] as const;

function Swatch({ name, swatch }: { name: string; swatch: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className={`size-9 rounded-control border border-rule ${swatch}`} />
      <span className="font-mono text-xs">{name}</span>
    </li>
  );
}

function Tokens() {
  return (
    <div className="space-y-8 p-6">
      <section>
        <h2 className="mb-3 text-lg font-bold">Surfaces and state</h2>
        <ul className="grid grid-cols-3 gap-3">
          {surfaces.map(([name, swatch]) => (
            <Swatch key={name} name={name} swatch={swatch} />
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-bold">Category hues</h2>
        <ul className="grid grid-cols-3 gap-3">
          {(Object.keys(categories) as Category[]).map((name) => (
            <Swatch key={name} name={name} swatch={categories[name]} />
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-bold">Type</h2>
        <p className="text-xl font-bold">Title 22 / Zen Kaku Gothic New 700</p>
        <p className="text-lg font-medium">Heading 18 / 500</p>
        <p className="text-base">Body 14 / 400, the working size of the app.</p>
        <p className="text-sm text-ink-muted">Secondary 13, muted ink.</p>
        <p className="font-mono text-sm">{'{ "mono": "JetBrains Mono 13" }'}</p>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-bold">Dot grid</h2>
        <div className="dot-grid h-24 rounded-panel border border-rule" />
      </section>
    </div>
  );
}

const meta = preview.meta({ component: Tokens, parameters: { layout: "fullscreen" } });

export const Overview = meta.story();
