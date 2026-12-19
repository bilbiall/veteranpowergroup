import Link from "next/link";
import { documentSortOptions, type DocumentSort } from "@/lib/document-list";

export default function DocumentListControls({ path, sort, direction, showAll, count }: {
  path: string;
  sort: DocumentSort;
  direction: string;
  showAll: boolean;
  count: number;
}) {
  function href(nextSort: DocumentSort, nextDirection: string, all: boolean) {
    const params = new URLSearchParams({ sort: nextSort, direction: nextDirection });
    if (all) params.set("show", "all");
    return `${path}?${params.toString()}`;
  }
  return <>
    <nav className="document-list-sorts" aria-label="Sort documents">
      <span>Sort by</span>
      {documentSortOptions.map((option) => {
        const selected = sort === option;
        const nextDirection = selected ? direction === "asc" ? "desc" : "asc" : option === "created" ? "desc" : "asc";
        return <Link key={option} className="table-action" aria-current={selected ? "true" : undefined} href={href(option, nextDirection, showAll)}>
          {option[0].toUpperCase() + option.slice(1)}{selected ? direction === "asc" ? " ↑" : " ↓" : ""}
        </Link>;
      })}
    </nav>
    {count > 5 && <p><Link className="dashboard-button" href={href(sort, direction, !showAll)}>{showAll ? "Show less" : `Show more (${count - 5})`}</Link></p>}
  </>;
}
