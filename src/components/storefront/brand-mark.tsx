/* BrandMark — the two-leaf mark with the JEB Online wordmark and, from
   md, the tagline. One forest leaf, one marigold leaf, one stem; the
   wordmark is Inter 800 (the serif display face is for headlines only).
   tone="light" (cream surfaces: header) renders ink text; tone="dark"
   (forest surfaces: footer) renders white text and a cream stem so the
   mark reads on ink. Replaces the generic public/logo.svg placeholder,
   which must not be used. */

export default function BrandMark({
  tone = "light",
  tagline = true,
}: {
  tone?: "light" | "dark";
  tagline?: boolean;
}) {
  const dark = tone === "dark";
  return (
    <span className="flex items-center gap-2.5">
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        aria-hidden="true"
        className="shrink-0 md:size-8"
      >
        {/* forest leaf */}
        <path
          d="M14.5 25 C 15 17, 19 10.5, 26 8.5 C 25.5 17, 21 23.5, 14.5 25 Z"
          fill={dark ? "#8FD3A8" : "#173D2B"}
        />
        {/* marigold leaf */}
        <path
          d="M13 25 C 12.8 19, 10 13.8, 4.5 11.8 C 5 18.6, 8.4 23.6, 13 25 Z"
          fill="#D99A35"
        />
        {/* stem */}
        <path
          d="M13.8 25.6 C 12.6 19, 13 12.6, 15.8 6.8"
          stroke={dark ? "#F5F0E5" : "#173D2B"}
          strokeWidth="1.7"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
      <span className="flex min-w-0 flex-col leading-none">
        <span
          className={`whitespace-nowrap text-[17px] font-extrabold tracking-tight md:text-[20px] ${
            dark ? "text-white" : "text-ink"
          }`}
        >
          JEB Online
        </span>
        {tagline && (
          <span
            className={`mt-1 hidden whitespace-nowrap text-[12px] lg:block ${
              dark ? "text-white/70" : "text-hush"
            }`}
          >
            Buy Smart. Grow Together.
          </span>
        )}
      </span>
    </span>
  );
}
