import type { MetadataRoute } from "next";

/**
 * Cockpit ma być NIEWIDOCZNY dla wyszukiwarek i botów.
 * Cała aplikacja zwraca `Disallow: /` — żaden crawler się nie powinien
 * tutaj zapuszczać.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        disallow: "/",
      },
    ],
  };
}
