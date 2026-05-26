import { ImageResponse } from "next/og";

/**
 * Apple touch icon — 180×180 PNG.
 *
 * Wyświetla się gdy user doda chillinlodz.pl na home screen iPhone'a.
 * Używamy uproszczonej grafiki fasady kamienicy (bez tekstu) na białym tle
 * z lekkim padding, żeby ikonka wyglądała ostro w gridzie iOS.
 *
 * Next.js automatycznie generuje plik /apple-icon i wstawia
 * <link rel="apple-touch-icon" href="/apple-icon"> w <head>.
 */

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#ffffff",
          padding: 24,
        }}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 64 64"
          fill="#4a4a4a"
          width="100%"
          height="100%"
        >
          <rect x="14" y="14" width="36" height="6" />
          <rect x="14" y="40" width="36" height="4" />
          <rect x="6" y="22" width="6" height="22" />
          <rect x="14" y="26" width="4" height="14" />
          <rect x="20" y="22" width="6" height="22" />
          <rect x="28" y="22" width="8" height="18" />
          <rect x="38" y="22" width="6" height="22" />
          <rect x="46" y="26" width="4" height="14" />
          <rect x="52" y="22" width="6" height="22" />
        </svg>
      </div>
    ),
    { ...size }
  );
}
