import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { PasswordResetWizard } from "../../components/PasswordResetWizard";
import { getCurrentUser } from "../../lib/auth";

export const metadata: Metadata = {
  title: "Reset hasła",
  robots: { index: false, follow: false },
};

export default async function ForgotPasswordPage() {
  const user = await getCurrentUser();
  if (user) redirect("/konto");

  return (
    <div className="pt-28 min-h-screen bg-neutral-50 pb-16">
      <div className="mx-auto max-w-md px-6 py-8">
        <div className="rounded-2xl bg-white border border-neutral-200 p-8 shadow-sm">
          <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-brand-dark text-white mb-5 mx-auto">
            <KeyRound size={20} />
          </div>
          <h1 className="text-2xl font-medium text-brand-dark text-center mb-1">
            Zresetuj hasło
          </h1>
          <p className="text-sm text-neutral-500 text-center mb-6">
            Wyślemy Ci kod SMS lub link emailem
          </p>
          <PasswordResetWizard />
        </div>
        <p className="mt-6 text-center text-xs text-neutral-400">
          <Link href="/" className="hover:text-brand-dark">
            ← Powrót do strony głównej
          </Link>
        </p>
      </div>
    </div>
  );
}
