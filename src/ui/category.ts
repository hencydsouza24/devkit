export const categories = {
  format: "bg-cat-format",
  encode: "bg-cat-encode",
  hash: "bg-cat-hash",
  text: "bg-cat-text",
  network: "bg-cat-network",
  convert: "bg-cat-convert",
} as const;

export type Category = keyof typeof categories;
