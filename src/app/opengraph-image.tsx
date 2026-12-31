import { ImageResponse } from "next/og";

/* The social card — the same face as the shop: warm cream, deep forest
   type, the two-leaf mark, one marigold accent line. Rendered once at
   request time and cached; every page that doesn't declare its own og
   image inherits it. */

export const alt = "Jeb Online — Grains and hardware from Kampala";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#F5F0E5",
          padding: 64,
        }}
      >
        {/* top row — the two-leaf mark and wordmark */}
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width="72" height="72" viewBox="0 0 32 32">
            <path
              d="M14.5 25 C 15 17, 19 10.5, 26 8.5 C 25.5 17, 21 23.5, 14.5 25 Z"
              fill="#173D2B"
            />
            <path
              d="M13 25 C 12.8 19, 10 13.8, 4.5 11.8 C 5 18.6, 8.4 23.6, 13 25 Z"
              fill="#D99A35"
            />
            <path
              d="M13.8 25.6 C 12.6 19, 13 12.6, 15.8 6.8"
              stroke="#173D2B"
              strokeWidth="1.7"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          <div
            style={{
              color: "#173D2B",
              fontSize: 64,
              fontWeight: 800,
              letterSpacing: -2,
              display: "flex",
            }}
          >
            JEB Online
          </div>
        </div>

        {/* middle — the promise */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              color: "#173D2B",
              fontSize: 88,
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: -3,
              display: "flex",
            }}
          >
            Grains &amp; hardware.
          </div>
          <div
            style={{
              color: "#173D2B",
              fontSize: 88,
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: -3,
              display: "flex",
            }}
          >
            Delivered from Kampala.
          </div>
        </div>

        {/* bottom row — the origin line over a marigold rule */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          <div style={{ display: "flex", height: 8, backgroundColor: "#D99A35" }} />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              color: "#66665E",
              fontSize: 30,
            }}
          >
            <div style={{ display: "flex" }}>Buy Smart. Grow Together.</div>
            <div style={{ display: "flex" }}>KAMPALA, UGANDA</div>
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
