import React from 'react';

/**
 * Crisp engineering cross-section SVG icons for every SmartWall structure type
 * and Quick Pavement. Designed for neutral CAD UI surfaces.
 */
export default function StructureTypeIcon({
  typeKey = 'RS_WALL',
  active = false,
  className = 'w-12 h-9',
}) {
  const key = String(typeKey || 'RS_WALL').toUpperCase();
  const face = active ? '#111827' : '#334155';
  const strap = active ? '#1e40af' : '#475569';
  const fill = active ? '#e2e8f0' : '#f1f5f9';
  const accent = active ? '#22543d' : '#64748b';
  const ground = '#94a3b8';

  return (
    <svg
      viewBox="0 0 64 42"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {key === 'RS_WALL' && (
        <>
          <line x1="2" y1="36" x2="62" y2="36" stroke={ground} strokeWidth="1.5" />
          <rect x="16" y="8" width="40" height="28" fill={fill} />
          <rect x="12" y="7" width="4.5" height="29" fill={face} />
          <rect x="10" y="34" width="8.5" height="2.5" fill={face} />
          <line x1="16.5" y1="13" x2="44" y2="13" stroke={strap} strokeWidth="1.6" />
          <line x1="16.5" y1="20" x2="42" y2="20" stroke={strap} strokeWidth="1.6" />
          <line x1="16.5" y1="27" x2="40" y2="27" stroke={strap} strokeWidth="1.6" />
          <line x1="16.5" y1="33" x2="39" y2="33" stroke={strap} strokeWidth="1.6" />
          <rect x="16" y="5.5" width="40" height="2.2" fill={face} opacity="0.65" />
        </>
      )}

      {key === 'BRIDGE_ABUTMENT' && (
        <>
          <line x1="2" y1="36" x2="62" y2="36" stroke={ground} strokeWidth="1.5" />
          <rect x="26" y="13" width="32" height="23" fill={fill} />
          <rect x="22" y="12" width="4.5" height="24" fill={face} />
          {/* Bridge seat & girder deck */}
          <rect x="21" y="9" width="16" height="3.5" fill={face} />
          <rect x="23" y="6.5" width="4" height="2.5" fill={accent} />
          <rect x="2" y="3" width="29" height="4" fill={face} opacity="0.88" />
          <line x1="26.5" y1="17" x2="50" y2="17" stroke={strap} strokeWidth="1.5" />
          <line x1="26.5" y1="23" x2="48" y2="23" stroke={strap} strokeWidth="1.5" />
          <line x1="26.5" y1="29" x2="46" y2="29" stroke={strap} strokeWidth="1.5" />
          <line x1="26.5" y1="34" x2="45" y2="34" stroke={strap} strokeWidth="1.5" />
        </>
      )}

      {key === 'APPROACH_RAMP' && (
        <>
          <line x1="2" y1="36" x2="62" y2="36" stroke={ground} strokeWidth="1.5" />
          <rect x="12" y="10" width="40" height="26" fill={fill} />
          <rect x="8.5" y="9" width="4" height="27" fill={face} />
          <rect x="51.5" y="9" width="4" height="27" fill={face} />
          <rect x="8.5" y="7" width="47" height="2.5" fill={face} opacity="0.72" />
          {/* Opposing strap layers */}
          <line x1="12.5" y1="15" x2="29" y2="15" stroke={strap} strokeWidth="1.5" />
          <line x1="35" y1="15" x2="51.5" y2="15" stroke={strap} strokeWidth="1.5" />
          <line x1="12.5" y1="22" x2="28" y2="22" stroke={strap} strokeWidth="1.5" />
          <line x1="36" y1="22" x2="51.5" y2="22" stroke={strap} strokeWidth="1.5" />
          <line x1="12.5" y1="29" x2="28" y2="29" stroke={strap} strokeWidth="1.5" />
          <line x1="36" y1="29" x2="51.5" y2="29" stroke={strap} strokeWidth="1.5" />
        </>
      )}

      {key === 'SHORED_WALL' && (
        <>
          <line x1="2" y1="36" x2="62" y2="36" stroke={ground} strokeWidth="1.5" />
          <rect x="16" y="10" width="24" height="26" fill={fill} />
          <rect x="12" y="9" width="4.5" height="27" fill={face} />
          {/* Rigid soldier-pile shoring wall */}
          <rect x="40" y="7" width="4.5" height="33" fill={face} opacity="0.92" />
          <rect x="44.5" y="10" width="14" height="26" fill={ground} opacity="0.22" />
          <line x1="16.5" y1="15" x2="39" y2="15" stroke={strap} strokeWidth="1.6" />
          <line x1="16.5" y1="22" x2="39" y2="22" stroke={strap} strokeWidth="1.6" />
          <line x1="16.5" y1="29" x2="39" y2="29" stroke={strap} strokeWidth="1.6" />
        </>
      )}

      {key === 'TIERED_WALL' && (
        <>
          <line x1="2" y1="36" x2="62" y2="36" stroke={ground} strokeWidth="1.5" />
          {/* Lower tier */}
          <rect x="12" y="21" width="44" height="15" fill={fill} />
          <rect x="8.5" y="20" width="4" height="16" fill={face} />
          <line x1="12.5" y1="25" x2="34" y2="25" stroke={strap} strokeWidth="1.5" />
          <line x1="12.5" y1="31" x2="32" y2="31" stroke={strap} strokeWidth="1.5" />
          {/* Upper tier stepped back */}
          <rect x="27" y="7" width="29" height="14" fill={fill} />
          <rect x="23.5" y="6" width="4" height="15" fill={face} />
          <line x1="27.5" y1="11" x2="48" y2="11" stroke={strap} strokeWidth="1.5" />
          <line x1="27.5" y1="17" x2="46" y2="17" stroke={strap} strokeWidth="1.5" />
          {/* Bench line */}
          <line x1="12.5" y1="20.5" x2="23.5" y2="20.5" stroke={accent} strokeWidth="1.8" />
        </>
      )}

      {key === 'RS_SLOPE' && (
        <>
          <line x1="2" y1="36" x2="62" y2="36" stroke={ground} strokeWidth="1.5" />
          <polygon points="8,36 25,9 58,9 58,36" fill={fill} />
          <line x1="8" y1="36" x2="25" y2="9" stroke={accent} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="22" y1="14" x2="48" y2="14" stroke={strap} strokeWidth="1.6" />
          <line x1="17.5" y1="21" x2="45" y2="21" stroke={strap} strokeWidth="1.6" />
          <line x1="13" y1="28" x2="42" y2="28" stroke={strap} strokeWidth="1.6" />
          <line x1="10" y1="33" x2="40" y2="33" stroke={strap} strokeWidth="1.6" />
        </>
      )}

      {key === 'BASAL_EMBANKMENT' && (
        <>
          <rect x="4" y="29" width="56" height="9" fill={ground} opacity="0.25" />
          <polygon points="6,29 21,10 43,10 58,29" fill={fill} stroke={face} strokeWidth="1.5" strokeLinejoin="round" />
          <line x1="21" y1="10" x2="43" y2="10" stroke={face} strokeWidth="2.4" />
          {/* Double basal mats */}
          <line x1="5" y1="27.2" x2="59" y2="27.2" stroke={accent} strokeWidth="1.8" strokeDasharray="3 1.5" />
          <line x1="5" y1="30.2" x2="59" y2="30.2" stroke={strap} strokeWidth="1.8" />
        </>
      )}

      {key === 'QUICK_PAVEMENT' && (
        <>
          <rect x="8" y="6" width="48" height="4.5" fill="#1f2937" />
          <rect x="8" y="10.5" width="48" height="5.5" fill="#475569" />
          <rect x="8" y="16" width="48" height="8" fill="#94a3b8" />
          <line x1="6" y1="24" x2="58" y2="24" stroke={accent} strokeWidth="2.2" strokeDasharray="3 1.5" />
          <rect x="8" y="24.5" width="48" height="7" fill="#cbd5e1" />
          <rect x="8" y="31.5" width="48" height="6" fill="#d6c3a5" />
        </>
      )}
    </svg>
  );
}
