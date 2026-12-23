import { PRODUCT_NAME } from "@/lib/product";

/** The clay slate in the mark. Use --terra for anything people have to read. */
const CLAY = "#E4572E";

/**
 * The roof: five slates, one lit. The slates take the text colour, so the mark
 * works on light and dark. The same shapes are drawn in app/icon.svg.
 */
export function LogoMark({ height = 22 }: { height?: number }) {
  return (
    <svg
      height={height}
      viewBox="0 0 64 39"
      fill="currentColor"
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0 }}
    >
      <path d="M18 1h12.5v17.500H9.960z" />
      <path d="M33.500 1H46l8.040 17.500H33.500z" fill={CLAY} />
      <path d="M8.580 21.500H17V39H.540z" />
      <path d="M20 21.500h24V39H20z" />
      <path d="M47 21.500h8.420L63.460 39H47z" />
    </svg>
  );
}

/** The mark and the name together. */
export function Logo({ height = 22 }: { height?: number }) {
  return (
    <span className="logo" style={{ fontSize: height * 0.92 }}>
      <LogoMark height={height} />
      {PRODUCT_NAME}
    </span>
  );
}
