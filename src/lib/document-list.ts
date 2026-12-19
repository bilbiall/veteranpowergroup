type DocumentListRecord = {
  id: string;
  createdAt: Date;
  total: number;
  customer: { name: string; company: string | null };
  _count: { items: number };
};

export const documentSortOptions = ["customer", "total", "items", "created"] as const;
export type DocumentSort = typeof documentSortOptions[number];

export function documentList<T extends DocumentListRecord>(records: T[], sortParam: unknown, directionParam: unknown, showAll: boolean) {
  const sort: DocumentSort = documentSortOptions.includes(sortParam as DocumentSort) ? sortParam as DocumentSort : "created";
  const direction = directionParam === "asc" ? "asc" : directionParam === "desc" ? "desc" : sort === "created" ? "desc" : "asc";
  const sorted = [...records].sort((a, b) => {
    const value = sort === "customer"
      ? a.customer.name.localeCompare(b.customer.name, undefined, { sensitivity: "base" }) || (a.customer.company ?? "").localeCompare(b.customer.company ?? "", undefined, { sensitivity: "base" })
      : sort === "total" ? a.total - b.total
      : sort === "items" ? a._count.items - b._count.items
      : a.createdAt.getTime() - b.createdAt.getTime();
    return (direction === "asc" ? value : -value) || b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id);
  });
  return { sort, direction, visible: showAll ? sorted : sorted.slice(0, 5) };
}
