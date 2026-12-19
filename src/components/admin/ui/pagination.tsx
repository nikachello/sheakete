"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "./field";

/** "1–25 / 214", page size, previous / next. Sits under the table box. */
export function Pagination({ pageIndex, pageSize, total, onPageChange, onPageSizeChange, sizes = [25, 50, 100] }: {
  pageIndex: number;
  pageSize: number;
  total: number;
  onPageChange: (index: number) => void;
  onPageSizeChange: (size: number) => void;
  sizes?: number[];
}) {
  const from = total === 0 ? 0 : pageIndex * pageSize + 1;
  const to = Math.min(total, (pageIndex + 1) * pageSize);
  const last = Math.max(0, Math.ceil(total / pageSize) - 1);
  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-t border-zinc-200 bg-white px-3 text-body text-zinc-500">
      <span className="tabular-nums">{from}–{to} / {total}</span>
      <div className="flex items-center gap-2">
        <NativeSelect size="sm" className="w-20" aria-label="ჩანაწერი გვერდზე" value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}>
          {sizes.map((s) => <option key={s} value={s}>{s}</option>)}
        </NativeSelect>
        <Button variant="outline" size="icon-sm" aria-label="წინა გვერდი" title="წინა გვერდი"
          disabled={pageIndex <= 0} onClick={() => onPageChange(pageIndex - 1)}>
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="icon-sm" aria-label="შემდეგი გვერდი" title="შემდეგი გვერდი"
          disabled={pageIndex >= last} onClick={() => onPageChange(pageIndex + 1)}>
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}
