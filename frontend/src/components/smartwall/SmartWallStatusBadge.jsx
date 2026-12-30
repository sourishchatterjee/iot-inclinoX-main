import React from 'react';

const STATUS_MAP = {
  DRAFT: { label: 'Draft', cls: 'bg-[#f4f4f5] text-[#52525b] border-[#d4d4d8]' },
  SUBMITTED: { label: 'Submitted', cls: 'bg-[#f1f5f9] text-[#334155] border-[#cbd5e1]' },
  UNDER_REVIEW: { label: 'Under review', cls: 'bg-[#f1f5f9] text-[#1e3a5f] border-[#cbd5e1]' },
  APPROVED: { label: 'Approved', cls: 'bg-[#f0f6f2] text-[#22543d] border-[#c6d8ce]' },
  REJECTED: { label: 'Rejected', cls: 'bg-[#f9f1f1] text-[#7f2b2b] border-[#dfc5c5]' },
  ENGINEERING_REVIEW_REQUIRED: { label: 'Review required', cls: 'bg-[#f9f5ec] text-[#6e5018] border-[#dfd3b8]' },
  SAFE: { label: 'Safe', cls: 'bg-[#f0f6f2] text-[#22543d] border-[#c6d8ce]' },
  PASS: { label: 'Pass', cls: 'bg-[#f0f6f2] text-[#22543d] border-[#c6d8ce]' },
  WARNING: { label: 'Warning', cls: 'bg-[#f9f5ec] text-[#6e5018] border-[#dfd3b8]' },
  FAIL: { label: 'Fail', cls: 'bg-[#f9f1f1] text-[#7f2b2b] border-[#dfc5c5]' },
  NOT_EVALUATED: { label: 'Not evaluated', cls: 'bg-[#f4f4f5] text-[#52525b] border-[#d4d4d8]' },
};

export default function SmartWallStatusBadge({ status, labelOverride = null }) {
  const cfg = STATUS_MAP[String(status || 'DRAFT').toUpperCase()] || STATUS_MAP.DRAFT;

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded border text-xs font-normal whitespace-nowrap ${cfg.cls}`}>
      {labelOverride || cfg.label}
    </span>
  );
}
