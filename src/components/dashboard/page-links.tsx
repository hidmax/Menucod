import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { buttonClass } from "@/components/ui/button";
import { pageHref, type SearchParams } from "@/lib/pagination";

export function PageLinks({
  path,
  params,
  pageKey,
  pagination,
  label,
}: {
  path: string;
  params: SearchParams;
  pageKey: string;
  pagination: { page: number; pages: number; total: number };
  label: string;
}) {
  const { page, pages, total } = pagination;
  if (pages <= 1) return null;
  return (
    <nav aria-label={label} className="mt-4 flex flex-wrap items-center gap-3 text-sm">
      {page > 1 ? (
        <Link
          className={buttonClass({ variant: "secondary" })}
          href={pageHref(path, params, pageKey, page - 1)}
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Назад
        </Link>
      ) : null}
      <span className="text-muted">
        Страница {page} из {pages} · всего {total}
      </span>
      {page < pages ? (
        <Link
          className={buttonClass({ variant: "secondary" })}
          href={pageHref(path, params, pageKey, page + 1)}
        >
          Далее
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      ) : null}
    </nav>
  );
}
