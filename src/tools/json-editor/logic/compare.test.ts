import { LosslessNumber, parse } from "lossless-json";
import { describe, expect, it } from "vitest";
import { compare, diffIndex } from "./compare";
import { parseJson } from "./content";

function parsed(text: string): unknown {
  const result = parseJson(text);
  if (!result.ok) throw new Error(result.message);
  return result.value;
}

function run(left: string, right: string) {
  return compare(parsed(left), parsed(right));
}

function nested(depth: number, leaf: unknown): unknown {
  let value: unknown = leaf;
  for (let i = 0; i < depth; i++) value = { a: value };
  return value;
}

describe("compare: equality", () => {
  it("identical documents give zero entries", () => {
    const doc = '{"a":[1,{"b":"x"}],"c":null,"d":true}';
    const result = run(doc, doc);
    expect(result.entries).toEqual([]);
    expect(result.counts).toEqual({ added: 0, removed: 0, changed: 0 });
    expect(result.approximate).toBe(false);
  });

  it("key order differences give zero entries", () => {
    const result = run('{"a":1,"b":{"x":1,"y":2}}', '{"b":{"y":2,"x":1},"a":1}');
    expect(result.entries).toEqual([]);
  });
});

describe("compare: objects", () => {
  it("reports an added key with only a right path", () => {
    const result = run('{"a":1}', '{"a":1,"b":2}');
    expect(result.entries).toEqual([{ kind: "added", leftPath: null, rightPath: ["b"] }]);
    expect(result.counts).toEqual({ added: 1, removed: 0, changed: 0 });
  });

  it("reports a removed key with only a left path", () => {
    const result = run('{"a":1,"b":2}', '{"a":1}');
    expect(result.entries).toEqual([{ kind: "removed", leftPath: ["b"], rightPath: null }]);
    expect(result.counts).toEqual({ added: 0, removed: 1, changed: 0 });
  });

  it("reports a changed scalar with both paths", () => {
    const result = run('{"a":1}', '{"a":2}');
    expect(result.entries).toEqual([{ kind: "changed", leftPath: ["a"], rightPath: ["a"] }]);
  });

  it("reports a type change (1 vs \"1\") as changed", () => {
    const result = run('{"a":1}', '{"a":"1"}');
    expect(result.entries).toEqual([{ kind: "changed", leftPath: ["a"], rightPath: ["a"] }]);
  });

  it("reports a nested change at path [a, b] and not its containers", () => {
    const result = run('{"a":{"b":1,"c":2}}', '{"a":{"b":9,"c":2}}');
    expect(result.entries).toEqual([{ kind: "changed", leftPath: ["a", "b"], rightPath: ["a", "b"] }]);
  });
});

describe("compare: numbers", () => {
  it("treats 1.10 vs 1.1 as changed", () => {
    expect(run("1.10", "1.1").counts.changed).toBe(1);
  });

  it("treats 1 vs 1 as equal", () => {
    expect(run("1", "1").entries).toEqual([]);
  });

  it("treats large integers differing in the last digit as changed", () => {
    const result = run('{"n":12345678901234567890}', '{"n":12345678901234567891}');
    expect(result.counts.changed).toBe(1);
  });

  it("compares lossless numbers built directly by their text value", () => {
    expect(compare(new LosslessNumber("2.0"), new LosslessNumber("2.0")).entries).toEqual([]);
    expect(compare(parse("[1.0]"), parse("[1]")).counts.changed).toBe(1);
  });
});

describe("compare: arrays", () => {
  it("inserting one item in the middle yields exactly one added", () => {
    const result = run("[1,2,3,4,5]", "[1,2,9,3,4,5]");
    expect(result.entries).toEqual([{ kind: "added", leftPath: null, rightPath: ["2"] }]);
  });

  it("removing the first item yields one removed", () => {
    const result = run("[1,2,3]", "[2,3]");
    expect(result.entries).toEqual([{ kind: "removed", leftPath: ["0"], rightPath: null }]);
  });

  it("reordering yields removed plus added, not nested changes", () => {
    const result = run("[1,2,3]", "[2,3,1]");
    expect(result.entries).toEqual([
      { kind: "removed", leftPath: ["0"], rightPath: null },
      { kind: "added", leftPath: null, rightPath: ["2"] },
    ]);
  });

  it("pairs a gap between anchors and recurses with differing left and right paths", () => {
    const result = run(
      '[{"id":0},{"x":1},{"id":2},{"id":3}]',
      '[{"id":-1},{"id":0},{"x":2},{"id":2},{"id":3}]',
    );
    expect(result.entries).toEqual([
      { kind: "added", leftPath: null, rightPath: ["0"] },
      { kind: "changed", leftPath: ["1", "x"], rightPath: ["2", "x"] },
    ]);
  });

  it("reports extras beyond the shorter gap as added or removed", () => {
    const result = run("[0,1,2,3,9]", "[0,8,9]");
    expect(result.entries).toEqual([
      { kind: "changed", leftPath: ["1"], rightPath: ["1"] },
      { kind: "removed", leftPath: ["2"], rightPath: null },
      { kind: "removed", leftPath: ["3"], rightPath: null },
    ]);
  });
});

describe("compare: scalar roots", () => {
  it("compare(5, 5) is empty", () => {
    expect(compare(5, 5).entries).toEqual([]);
  });

  it("compare(5, 6) is one changed at the root path", () => {
    expect(compare(5, 6).entries).toEqual([{ kind: "changed", leftPath: [], rightPath: [] }]);
  });

  it("compare(null, {}) is one changed", () => {
    const result = compare(null, {});
    expect(result.entries).toHaveLength(1);
    expect(result.counts.changed).toBe(1);
  });

  it("compare({}, []) is one changed", () => {
    const result = compare({}, []);
    expect(result.entries).toEqual([{ kind: "changed", leftPath: [], rightPath: [] }]);
  });
});

describe("diffIndex", () => {
  it("returns removed for a removed key on the left and undefined for untouched", () => {
    const result = run('{"a":1,"b":2}', '{"b":2}');
    const left = diffIndex(result, "left");
    expect(left(["a"])).toBe("removed");
    expect(left(["b"])).toBeUndefined();
  });

  it("uses rightPath for the right side and omits removed entries there", () => {
    const result = run('{"a":1,"b":2,"c":3}', '{"b":5,"c":3,"d":4}');
    const left = diffIndex(result, "left");
    const right = diffIndex(result, "right");
    expect(left(["a"])).toBe("removed");
    expect(left(["d"])).toBeUndefined();
    expect(left(["b"])).toBe("changed");
    expect(right(["a"])).toBeUndefined();
    expect(right(["d"])).toBe("added");
    expect(right(["b"])).toBe("changed");
  });

  it("distinguishes paths whose keys contain separators", () => {
    const result = compare({ "a.b": 1, a: { b: 1 } }, { "a.b": 2, a: { b: 1 } });
    const left = diffIndex(result, "left");
    expect(left(["a.b"])).toBe("changed");
    expect(left(["a", "b"])).toBeUndefined();
  });
});

describe("compare: bounds", () => {
  it("does not throw on 10,000-level nesting and reports changed at the cutoff node", () => {
    const left = nested(10_000, 1);
    const right = nested(10_000, 2);
    const result = compare(left, right);
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.kind).toBe("changed");
    expect(result.entries[0]?.leftPath).toHaveLength(200);
    expect(result.entries[0]?.rightPath).toHaveLength(200);
  });

  it("honours a custom maxDepth", () => {
    const result = compare(nested(10, 1), nested(10, 2), { maxDepth: 3 });
    expect(result.entries).toEqual([{ kind: "changed", leftPath: ["a", "a", "a"], rightPath: ["a", "a", "a"] }]);
  });

  it("reports nothing for identical 10,000-level nesting", () => {
    expect(compare(nested(10_000, 1), nested(10_000, 1)).entries).toEqual([]);
  });

  it("falls back to index matching and flags approximate beyond maxLcsCells", () => {
    const left = Array.from({ length: 3000 }, (_, i) => i);
    const right = left.slice();
    right[10] = -1;
    right[1500] = -2;
    right[2990] = -3;
    const result = compare(left, right, { maxLcsCells: 1_000 });
    expect(result.approximate).toBe(true);
    expect(result.counts.changed).toBe(3);
    expect(result.entries.map((e) => e.leftPath)).toEqual([["10"], ["1500"], ["2990"]]);
  });

  it("stays exact with the default cap on 1,000-item arrays", () => {
    const left = Array.from({ length: 1000 }, (_, i) => i);
    const right = left.slice();
    right.splice(500, 0, -1);
    right[10] = -2;
    const result = compare(left, right);
    expect(result.approximate).toBe(false);
    expect(result.counts).toEqual({ added: 1, removed: 0, changed: 1 });
  });
});

describe("compare: duplicate keys", () => {
  it("uses last-wins after parsing", () => {
    expect(run('{"a":1,"a":2}', '{"a":2}').entries).toEqual([]);
    expect(run('{"a":1,"a":2}', '{"a":1}').counts.changed).toBe(1);
  });
});
