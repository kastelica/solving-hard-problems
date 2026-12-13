import { ImageResponse } from "next/og";

export const alt = "Less outrage. More fixes.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          background: "#142f40",
          color: "#fffef8",
          padding: "72px",
        }}
      >
        <div style={{ display: "flex", fontSize: 28, letterSpacing: 3, textTransform: "uppercase", color: "#e7c3b6" }}>
          Solving Hard Problems
        </div>
        <div style={{ display: "flex", marginTop: 28, fontSize: 84, lineHeight: 1.02, fontWeight: 600, maxWidth: 980 }}>
          Less outrage. More fixes.
        </div>
      </div>
    ),
    { ...size },
  );
}
