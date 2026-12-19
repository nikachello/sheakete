"use client";

import { useId, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { placeLabel, type CourierPlace } from "@/lib/courier";
import { searchPlaces } from "@/lib/place-search";
import { cn } from "@/lib/utils";

/**
 * City / village field with the courier's places as suggestions. Typing
 * filters the list; ↑ ↓ move, Enter picks, Esc closes the list (not the
 * dialog). Free text stays allowed: a place the courier does not list can
 * still be typed and priced by hand.
 */
export function PlaceCombobox({ value, onChange, places, required, placeholder, invalid }: {
  value: string;
  onChange: (value: string) => void;
  places: readonly CourierPlace[];
  required?: boolean;
  placeholder?: string;
  invalid?: boolean;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => searchPlaces(places, value), [places, value]);
  // Nothing to suggest once the text is exactly the one match.
  const show = open && matches.length > 0 && !(matches.length === 1 && placeLabel(matches[0]) === value);

  const pick = (p: CourierPlace) => {
    onChange(placeLabel(p));
    setOpen(false);
  };

  return (
    <div className="relative">
      <Input
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show ? `${listId}-${active}` : undefined}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        required={required}
        placeholder={placeholder}
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        // Clicking a suggestion blurs the input first: the option handles mousedown, so it still picks.
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % matches.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i - 1 + matches.length) % matches.length); }
          else if (e.key === "Enter") { e.preventDefault(); pick(matches[active] ?? matches[0]); }
          // The dialog skips this Esc (see OrderFormDialog): it only closes the list.
          else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
        }}
      />
      {show && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-zinc-200 bg-white py-1 shadow-[0_4px_16px_rgb(0_0_0/0.08)]"
        >
          {matches.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cn("cursor-pointer px-2.5 py-1.5 text-body", i === active ? "bg-zinc-100 text-zinc-900" : "text-zinc-700")}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => { e.preventDefault(); pick(p); }}
            >
              {p.name}
              {placeLabel(p) !== p.name && <span className="text-zinc-500">, {p.municipality}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
