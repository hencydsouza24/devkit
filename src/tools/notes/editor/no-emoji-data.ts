// Stands in for BlockNote's emoji data (see vite.config.ts): 3 MB that only its emoji picker loads,
// and the picker is off in note-editor.tsx.
export function loadFrimousseData(): Promise<never> {
  return Promise.reject(new Error("The emoji picker is not bundled"));
}
