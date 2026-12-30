import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

function FloatingPopover({ anchorRef, open, width = 272, children }) {
  const [pos, setPos] = useState(null);

  useEffect(() => {
    if (!open || !anchorRef.current) return;
    const update = () => {
      const rect = anchorRef.current.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const placeBelow = rect.top < 160 && vh - rect.bottom > 120;
      const top = placeBelow ? rect.bottom + 6 : rect.top - 6;
      const left = Math.min(
        Math.max(10, rect.left + rect.width / 2 - width / 2),
        vw - width - 10,
      );
      setPos({ top, left, placeBelow });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [open, anchorRef, width]);

  if (!open || !pos) return null;

  return createPortal(
    <div
      role="tooltip"
      style={{
        position: 'fixed',
        top: pos.top,
        left: pos.left,
        width,
        transform: pos.placeBelow ? 'none' : 'translateY(-100%)',
        zIndex: 9999,
      }}
      className="pointer-events-none rounded border border-[#cfd5dc] bg-white px-3 py-2 text-xs leading-relaxed text-[#374151] shadow-sm"
    >
      {children}
    </div>,
    document.body,
  );
}

export function InfoTip({ title, text, width = 264, className = '' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  if (!text) return null;

  return (
    <span
      ref={ref}
      tabIndex={0}
      aria-label={title || text}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      className={`inline-flex items-center align-middle text-[#9ca3af] hover:text-[#1f2937] focus:text-[#1f2937] focus:outline-none cursor-help shrink-0 ${className}`}
    >
      <Info className="w-3.5 h-3.5" />
      <FloatingPopover anchorRef={ref} open={open} width={width}>
        {title && <div className="text-[#111827] mb-1 pb-1 border-b border-[#eef0f3]">{title}</div>}
        <div className="text-[#4b5563]">{text}</div>
      </FloatingPopover>
    </span>
  );
}

export function MathTip({ title, formula, substitution, result, note, width = 296, className = '' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  return (
    <span
      ref={ref}
      tabIndex={0}
      aria-label={`${title || 'Formula'}: ${formula || ''}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      className={`inline-flex items-center justify-center align-middle px-1 h-4 text-[10px] leading-none rounded border border-[#d1d5db] bg-white text-[#6b7280] hover:border-[#334155] hover:text-[#111827] focus:border-[#334155] focus:text-[#111827] focus:outline-none cursor-help shrink-0 select-none ${className}`}
    >
      fx
      <FloatingPopover anchorRef={ref} open={open} width={width}>
        {title && <div className="text-[#111827] mb-1.5">{title}</div>}
        {formula && (
          <div className="px-2 py-1 rounded bg-[#f7f8fa] border border-[#e5e7eb] text-[11px] text-[#111827] font-mono break-words">
            {formula}
          </div>
        )}
        {substitution && (
          <div className="mt-1.5 text-[11px] text-[#4b5563] font-mono break-words">
            = {substitution}
          </div>
        )}
        {result && (
          <div className="mt-1.5 pt-1 border-t border-[#eef0f3] flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[#6b7280]">Result</span>
            <span className="text-[#111827] font-mono">{result}</span>
          </div>
        )}
        {note && <div className="mt-1.5 text-[11px] text-[#6b7280]">{note}</div>}
      </FloatingPopover>
    </span>
  );
}

export default InfoTip;
