"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

export type CmsRowActionItem =
  | {
      id: string;
      label: string;
      icon?: string;
      href: string;
    }
  | {
      id: string;
      label: string;
      icon?: string;
      onSelect: () => void;
      disabled?: boolean;
    };

interface CmsRowActionsMenuProps {
  items: readonly CmsRowActionItem[];
  ariaLabel?: string;
}

const MENU_WIDTH_PX = 216;
const MENU_MARGIN_PX = 6;

export function CmsRowActionsMenu({
  items,
  ariaLabel = "More actions",
}: CmsRowActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedHeight = items.length * 40 + 16;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward =
      spaceBelow < estimatedHeight + MENU_MARGIN_PX &&
      rect.top > estimatedHeight + MENU_MARGIN_PX;

    const top = openUpward
      ? Math.max(8, rect.top - estimatedHeight - MENU_MARGIN_PX)
      : Math.min(
          window.innerHeight - estimatedHeight - 8,
          rect.bottom + MENU_MARGIN_PX,
        );

    const preferredLeft = rect.right - MENU_WIDTH_PX;
    const left = Math.max(
      8,
      Math.min(preferredLeft, window.innerWidth - MENU_WIDTH_PX - 8),
    );

    setCoords({ top, left });
  }, [items.length]);

  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleScrollOrResize = () => {
      setOpen(false);
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open]);

  if (items.length === 0) return null;

  const toggleMenu = () => {
    if (open) {
      setOpen(false);
      return;
    }
    updatePosition();
    setOpen(true);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleMenu}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={ariaLabel}
        className={`inline-flex items-center justify-center rounded-md border px-1.5 py-1 text-xs font-medium transition ${
          open
            ? "border-slate-300 bg-slate-100 text-slate-900"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        }`}
      >
        <MaterialIcon name="menu" className="!text-[16px] leading-none" />
      </button>

      {open && coords && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              style={{
                position: "fixed",
                top: `${coords.top}px`,
                left: `${coords.left}px`,
                width: `${MENU_WIDTH_PX}px`,
              }}
              className="z-50 rounded-lg border border-slate-200 bg-white py-1 shadow-lg ring-1 ring-slate-900/5"
            >
              {items.map((item) =>
                "href" in item ? (
                  <Link
                    key={item.id}
                    href={item.href}
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                  >
                    {item.icon ? (
                      <MaterialIcon
                        name={item.icon}
                        className="!text-[16px] text-slate-500"
                      />
                    ) : null}
                    <span>{item.label}</span>
                  </Link>
                ) : (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={() => {
                      setOpen(false);
                      item.onSelect();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {item.icon ? (
                      <MaterialIcon
                        name={item.icon}
                        className="!text-[16px] text-slate-500"
                      />
                    ) : null}
                    <span>{item.label}</span>
                  </button>
                ),
              )}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
