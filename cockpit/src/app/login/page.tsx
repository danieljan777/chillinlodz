import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { LoginForm } from "@/components/LoginForm";
import { getCurrentAdmin } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Logowanie",
  robots: { index: false, follow: false },
};

export default async function LoginPage() {
  const admin = await getCurrentAdmin();
  // Admin już zalogowany — odeślij na root, gdzie page.tsx zdecyduje:
  // portal selector vs redirect na ostatnio wybrany brand (cookie).
  if (admin) redirect("/");

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-accent text-white mb-6 mx-auto">
          <Lock size={20} />
        </div>
        <h1 className="text-2xl font-semibold text-cockpit-900 text-center mb-1">
          Cockpit
        </h1>
        <p className="text-sm text-cockpit-500 text-center mb-8">
          Panel administracyjny — zaloguj się żeby kontynuować
        </p>
        <div className="rounded-2xl bg-white border border-cockpit-200 p-6 shadow-sm">
          <LoginForm />
        </div>
        <p className="text-xs text-cockpit-400 text-center mt-6">
          Krok 1 z 2 — po haśle zostaniesz poproszony o kod uwierzytelnienia
        </p>
      </div>
    </div>
  );
}
