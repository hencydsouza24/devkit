import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { CompareRepository } from "@/lib/storage/compares";
import { SAVED_QUERY_KEY } from "@/tools/compare/repository";
import { StatusBadge } from "@/ui/atoms/status-badge/status-badge";
import { LibraryList } from "@/ui/organisms/library-list/library-list";

export interface SavedSidebarProps {
  repository: CompareRepository;
  onOpen(id: string): void;
  onRename(id: string, name: string): void;
  onDelete(id: string): void;
}

export function SavedSidebar({ repository, onOpen, onRename, onDelete }: SavedSidebarProps) {
  const [query, setQuery] = useState("");
  const { data, isError } = useQuery({
    queryKey: SAVED_QUERY_KEY,
    queryFn: () => repository.list(),
    staleTime: 0,
  });

  if (isError) return <StatusBadge status="error" label="Could not read saved comparisons" />;
  if (!data) return <StatusBadge status="pending" label="Loading saved comparisons" />;
  const needle = query.trim().toLowerCase();
  return (
    <LibraryList
      noun="comparisons"
      deleteDescription="It is removed from your saved list. An open tab keeps its text."
      items={data.filter((item) => item.name.toLowerCase().includes(needle))}
      query={query}
      onQueryChange={setQuery}
      onOpen={onOpen}
      onRename={onRename}
      onDelete={onDelete}
    />
  );
}
