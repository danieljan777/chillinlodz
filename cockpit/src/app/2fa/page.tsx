import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Smartphone } from "lucide-react";
import { TwoFactorForm } from "@/components/TwoFactorForm";
import { getCurrentAdmin, getPre2faEmail } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Weryfikacja dwuetapowa",
  robots: { index: false, follow: false },
};

export default async function TwoFactorPage() {
  // Już zalogowany? → root (portal selector lub redirect na ostatni brand)
  const admin = await getCurrentAdmin();
  if (admin) redirect("/");

  // Brak pre_2fa cookie? → cofnij na login
  const pre = await getPre2faEmail();
  if (!pre) redirect("/login");

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-accent text-white mb-6 mx-auto">
          <Smartphone size={20} />
        </div>
        <h1 className="text-2xl font-semibold text-cockpit-900 text-center mb-1">
          Weryfikacja dwuetapowa
        </h1>
        <p className="text-sm text-cockpit-500 text-center mb-8">
          Kontynuujemy logowanie jako{" "}
          <span className="font-medium text-cockpit-700">{pre}</span>
        </p>
        <div className="rounded-2xl bg-white border border-cockpit-200 p-6 shadow-sm">
          <TwoFactorForm />
        </div>
        <p className="text-xs text-cockpit-400 text-center mt-6">
          Krok 2 z 2 — sesja wygasa po 5 min jeśli nie wpiszesz kodu
        </p>
      </div>
    </div>
  );
}
