import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // /konto/* — strefa zalogowanego klienta z voucherami i zniżkami.
        // Boty wyszukiwarek + boty BCom (BookingBot, ExpediaBot) nie powinny
        // tu zaglądać. Same te ścieżki zawsze redirectują do /login bez
        // sesji, więc nie wyciekają nic ciekawego — ale lepiej dmuchać na
        // zimne i odciąć już na poziomie robots.txt.
        // /rejestracja jest publiczne (CTA do założenia konta), ale:
        // - /api/voucher/* i /api/auth/* — całkowicie zablokowane
        disallow: [
          "/api/",
          "/admin/",
          "/konto/",
          "/login",
          "/rezerwacja/",
        ],
      },
    ],
    sitemap: "https://chillinlodz.pl/sitemap.xml",
  };
}
