import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { DocumentRepository } from "@/lib/storage/documents";
import { filterLibrary } from "@/tools/json-editor/view/library-filter";
import { LIBRARY_QUERY_KEY } from "@/tools/json-editor/view/queries";
import { LibraryList } from "@/ui/organisms/library-list/library-list";
import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";

export interface LibrarySidebarProps {
  library: DocumentRepository;
  onOpen(id: string): void;
  onRename(id: string, name: string): Promise<void>;
  onDelete(id: string): Promise<void>;
}

export function LibrarySidebar({ library, onOpen, onRename, onDelete }: LibrarySidebarProps) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const { data, isError } = useQuery({
    queryKey: LIBRARY_QUERY_KEY,
    queryFn: () => library.list(),
    staleTime: 0,
    // Autosave changes sizes and times behind the list's back, so keep it fresh while it is open.
    refetchInterval: 3000,
  });

  function refresh() {
    return queryClient.invalidateQueries({ queryKey: LIBRARY_QUERY_KEY });
  }

  if (isError) return <StatusBadge status="error" label="Could not read the library" />;
  if (!data) return <StatusBadge status="pending" label="Loading library" />;
  return (
    <LibraryList
      items={filterLibrary(data, query)}
      query={query}
      onQueryChange={setQuery}
      onOpen={onOpen}
      onRename={(id, name) => void onRename(id, name).then(refresh)}
      onDelete={(id) => void onDelete(id).then(refresh)}
    />
  );
}
