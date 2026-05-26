import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { RegisterForm } from "../../components/AuthForms";
import { getCurrentUser } from "../../lib/auth";

export const metadata: Metadata = {
  title: "Załóż konto i odbierz -5%",
  description:
    "Zarejestruj się w Chill In Łódź — otrzymasz voucher na -5% na cały pobyt w dowolnym z naszych apartamentów.",
  robots: { index: true, follow: true },
};

export default async function RegisterPage() {
  const user = await getCurrentUser();
  if (user) redirect("/konto");

  return (
    <div className="pt-28 min-h-screen bg-neutral-50 pb-16">
      <div className="mx-auto max-w-md px-6 py-8">
        <div className="rounded-2xl bg-white border border-neutral-200 p-8 shadow-sm">
          {/* Hook hero */}
          <div className="flex items-center justify-center w-14 h-14 rounded-full bg-brand-warm/15 mb-4 mx-auto">
            <Sparkles size={26} className="text-brand-warm" />
          </div>
          <h1 className="text-3xl text-brand-dark mb-2 text-center">
            Załóż konto
          </h1>
          <p className="text-sm text-neutral-500 mb-6 text-center leading-relaxed">
            Zarejestruj się i odbierz <strong className="text-brand-dark">voucher -5%</strong>{" "}
            na cały pobyt w dowolnym z naszych apartamentów. Voucher trafi
            automatycznie do Twojego panelu.
          </p>
          <RegisterForm />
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
