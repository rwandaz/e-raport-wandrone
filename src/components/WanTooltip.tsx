import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

interface WanTooltipProps {
  content: ReactNode;
  title?: string;
  children: ReactNode;
  placement?: "top" | "bottom";
  className?: string;
}

/**
 * Tooltip instan bergaya E-Raport WanDrone (#0A0E16 / #2DD4BF).
 * Muncul langsung saat hover/focus tanpa delay browser native dan tidak terpotong overflow tabel.
 */
export function WanTooltip({
  content,
  title,
  children,
  placement = "top",
  className = "",
}: WanTooltipProps) {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    actualPlacement: "top" | "bottom";
  }>({ top: -9999, left: -9999, actualPlacement: placement });

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const tip = tipRef.current;
    if (!trigger || !tip) return;

    const rect = trigger.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const margin = 8;

    let actualPlacement: "top" | "bottom" = placement;
    let top =
      placement === "top"
        ? rect.top - tipRect.height - margin
        : rect.bottom + margin;

    if (placement === "top" && top < 8) {
      actualPlacement = "bottom";
      top = rect.bottom + margin;
    } else if (
      placement === "bottom" &&
      top + tipRect.height > window.innerHeight - 8
    ) {
      actualPlacement = "top";
      top = Math.max(8, rect.top - tipRect.height - margin);
    }

    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tipRect.width - 8));

    setCoords({ top, left, actualPlacement });
  }, [placement]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, content, title, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open, updatePosition]);

  if (!content) return <>{children}</>;

  const childEl = isValidElement(children)
    ? cloneElement(children as ReactElement<{ tabIndex?: number }>, {})
    : children;

  return (
    <>
      <span
        ref={triggerRef}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className={`inline-flex items-center ${className}`}
      >
        {childEl}
      </span>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              zIndex: 9999,
            }}
            className="pointer-events-none max-w-[290px] rounded-lg border border-[#0F766E] bg-[#0A0E16] px-3 py-2 text-[11px] leading-snug text-[#E8EEF4] shadow-xl"
          >
            {title && (
              <div className="font-mono font-bold text-[#2DD4BF] mb-0.5">
                {title}
              </div>
            )}
            <div className="text-[#E8EEF4] font-normal">{content}</div>
          </div>,
          document.body
        )}
    </>
  );
}
