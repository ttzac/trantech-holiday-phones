/**
 * Official TranTech Computers logo, reproduced from the vector symbol published on
 * https://www.trantech.com.au/ (same paths, proportions and colour roles). Rendered inline so it
 * stays crisp and loads no third-party assets. Do not alter the geometry.
 */
export function TranTechLogo({ className, title = "TranTech Computers", tone = "light" }: { className?: string; title?: string; tone?: "light" | "dark" }) {
  const ink = tone === "light" ? "#0c0e29" : "#e8ecff";
  const accent = "#00b5ef";
  const muted = tone === "light" ? "#5a5f83" : "#8f98c9";
  return (
    <svg viewBox="0 0 1021 401" className={className} role="img" aria-label={title} xmlns="http://www.w3.org/2000/svg">
      <title>{title}</title>
      <g fill="none" strokeWidth="11" strokeLinecap="butt" strokeLinejoin="round">
        <path stroke={accent} d="M214 35H62Q8 35 8 89V314Q8 368 62 368H692" />
        <path stroke={ink} d="M348 35H954Q1008 35 1008 89V314Q1008 368 954 368H806" />
      </g>
      <g fill="none" strokeWidth="9" stroke={accent}>
        <rect x="214" y="9" width="68" height="53" rx="26" />
        <rect x="282" y="13" width="33" height="45" rx="5" />
        <rect x="291" y="25" width="12" height="21" rx="2" />
      </g>
      <g fill="none" strokeWidth="9" stroke={ink}>
        <rect x="746" y="336" width="60" height="56" rx="27" />
        <rect x="724" y="344" width="23" height="40" rx="4" />
      </g>
      <g style={{ fontFamily: "var(--font-montserrat), Montserrat, Arial, sans-serif" }}>
        <text x="65" y="225" fontSize="152" fontWeight="800" textLength="440" lengthAdjust="spacingAndGlyphs" fill={ink}>
          TRAN
        </text>
        <text x="525" y="225" fontSize="152" fontWeight="800" textLength="420" lengthAdjust="spacingAndGlyphs" fill={accent}>
          TECH
        </text>
        <text x="215" y="302" fontSize="56" fontWeight="400" textLength="590" lengthAdjust="spacingAndGlyphs" fill={muted}>
          We make <tspan fontWeight="800">IT</tspan> happen.
        </text>
      </g>
    </svg>
  );
}

/** Compact mark from TranTech's published favicon, for tight spaces such as the collapsed sidebar. */
export function TranTechMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="9" fill="#171b60" />
      <path d="M9 12h22M20 12v18" stroke="#00b5ef" strokeWidth="4.5" strokeLinecap="round" fill="none" />
      <circle cx="31" cy="30" r="2.6" fill="#7c83ff" />
    </svg>
  );
}
