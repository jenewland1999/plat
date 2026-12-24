import { useId } from "react";
import { cn } from "cn";

const LEAF =
  "M16 2.2C18.6 2.4 19.9 4.6 18.9 6.6C21.6 5.9 23.9 8.2 22.4 10.6C21.7 11.6 20.6 11.9 19.9 11.9C23.4 12 26 15 24 17.6C23.2 18.6 21.8 18.7 20.9 18.5C23.2 20.2 23.1 23.4 20.4 24.2C19 24.7 17.6 24.3 16.9 25.2L16.9 29.6Q16 30.4 15.1 29.6L15.1 25.2C14.4 24.3 13 24.7 11.6 24.2C8.9 23.4 8.8 20.2 11.1 18.5C10.2 18.7 8.8 18.6 8 17.6C6 15 8.6 12 12.1 11.9C11.4 11.9 10.3 11.6 9.6 10.6C8.1 8.2 10.4 5.9 13.1 6.6C12.1 4.6 13.4 2.4 16 2.2Z";

/** Each vein runs from the midrib to a lobe and ends in a node, like a folder tree. */
const VEINS: [number, number, number, number][] = [
  [16, 10.5, 19.6, 8.3],
  [16, 10.5, 12.4, 8.3],
  [16, 15.5, 21.4, 14.4],
  [16, 15.5, 10.6, 14.4],
  [16, 20.5, 19.9, 21.2],
  [16, 20.5, 12.1, 21.2],
];

/**
 * The Oakmap mark: an oak leaf whose veins form a folder tree.
 * `growing` draws the veins in a loop, for loading states.
 */
export function OakmapLogo({
  className,
  growing = false,
}: {
  className?: string;
  growing?: boolean;
}) {
  const id = useId();
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden
      className={cn("shrink-0", growing && "oak-growing", className)}
    >
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4ade80" />
          <stop offset="1" stopColor="#15803d" />
        </linearGradient>
      </defs>
      <path className="oak-leaf" d={LEAF} fill={`url(#${id}g)`} />
      <g fill="none" stroke="#fff" strokeWidth={1.3} strokeLinecap="round" strokeOpacity={0.92}>
        <path className="oak-rib" d="M16 27V6.5" pathLength={1} />
        {VEINS.map(([x1, y1, x2, y2], n) => (
          <path
            key={n}
            className="oak-vein"
            style={{ "--n": n } as React.CSSProperties}
            d={`M${x1} ${y1}L${x2} ${y2}`}
            pathLength={1}
          />
        ))}
      </g>
      <g fill="#fff">
        {VEINS.map(([, , x, y], n) => (
          <circle
            key={n}
            className="oak-node"
            style={{ "--n": n, transformOrigin: `${x}px ${y}px` } as React.CSSProperties}
            cx={x}
            cy={y}
            r={1.25}
          />
        ))}
      </g>
    </svg>
  );
}
