"use client";
import { RefObject, useEffect, useState } from "react";

/**
 * Order button pinned to the bottom of the screen on the product page. It hides
 * while the order form itself is on screen, so it never covers the form.
 */
const StickyOrderBar = ({
  formRef,
  summary,
  onOrder,
}: {
  formRef: RefObject<HTMLElement | null>;
  summary: string;
  onOrder: () => void;
}) => {
  const [formVisible, setFormVisible] = useState(true);

  useEffect(() => {
    const form = formRef.current;
    if (!form || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setFormVisible(entry.isIntersecting),
      { threshold: 0.15 },
    );
    observer.observe(form);
    return () => observer.disconnect();
  }, [formRef]);

  // Room at the end of the page so the bar never hides the footer links.
  useEffect(() => {
    const previous = document.body.style.paddingBottom;
    document.body.style.paddingBottom = "5.5rem";
    return () => { document.body.style.paddingBottom = previous; };
  }, []);

  return (
    <div
      aria-hidden={formVisible}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-[#D9CFC2] bg-white/95 px-4 pt-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur transition-transform duration-200 pb-[calc(0.75rem+env(safe-area-inset-bottom))] ${
        formVisible ? "pointer-events-none translate-y-full" : "translate-y-0"
      }`}
    >
      <div className="mx-auto flex w-full max-w-3xl items-center gap-3">
        <p className="min-w-0 flex-1 font-bold text-[#3B2418] leading-tight">{summary}</p>
        <button
          type="button"
          tabIndex={formVisible ? -1 : 0}
          onClick={onOrder}
          className="shrink-0 rounded-full bg-[#8B5E3C] px-6 py-3 font-bold text-white shadow-md transition hover:bg-[#6d4a2e] active:scale-[0.98]"
        >
          შეუკვეთე
        </button>
      </div>
    </div>
  );
};

export default StickyOrderBar;
