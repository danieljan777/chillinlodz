import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { KeyRound, AlertTriangle } from "lucide-react";
import { SetNewPasswordForm } from "../../../components/SetNewPasswordForm";
import { verifyReset } from "../../../lib/password-reset";
import { getCurrentUser } from "../../../lib/auth";

export const metadata: Metadata = {
  title: "Reset hasła",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ token: string }>;
}

export default async function ResetPasswordPage({ params }: PageProps) {
  const user = await getCurrentUser();
  if (user) redirect("/konto");

  const { token } = await params;

  // Server-side weryfikacja tokenu — zanim pokażemy form do hasła upewnijmy się
  // że link jest aktywny. Inaczej user wpisuje hasło, klika submit i dopiero
  // wtedy widzi "link wygasł" — gorszy UX.
  const result = verifyReset(token);

  if (!result.valid) {
    return (
      <div className="pt-28 min-h-screen bg-neutral-50 pb-16">
        <div className="mx-auto max-w-md px-6 py-8">
          <div className="rounded-2xl bg-white border border-red-200 p-8 shadow-sm text-center">
            <div className="flex items-center justify-center w-14 h-14 rounded-full bg-red-50 mb-4 mx-auto">
              <AlertTriangle size={28} className="text-red-500" />
            </div>
            <h1 className="text-xl font-medium text-brand-dark mb-2">
              Link nieprawidłowy lub wygasł
            </h1>
            <p className="text-sm text-neutral-600 mb-6 leading-relaxed">
              {result.reason === "expired"
                ? "Ten link do resetu hasła wygasł (ważny był 15 minut)."
                : result.reason === "used"
                  ? "Ten link został już użyty."
                  : "Nie udało się zweryfikować tego linku."}{" "}
              Wygeneruj nowy.
            </p>
            <Link
              href="/zapomnialem-hasla"
              className="inline-flex items-center gap-2 rounded-full bg-brand-dark px-5 py-2.5 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
            >
              Wygeneruj nowy link
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-28 min-h-screen bg-neutral-50 pb-16">
      <div className="mx-auto max-w-md px-6 py-8">
        <div className="rounded-2xl bg-white border border-neutral-200 p-8 shadow-sm">
          <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-brand-dark text-white mb-5 mx-auto">
            <KeyRound size={20} />
          </div>
          <h1 className="text-2xl font-medium text-brand-dark text-center mb-1">
            Ustaw nowe hasło
          </h1>
          <p className="text-sm text-neutral-500 text-center mb-6">
            Cześć {result.user!.first_name} — wpisz nowe hasło do swojego konta
          </p>
          <SetNewPasswordForm token={token} />
        </div>
      </div>
    </div>
  );
}
