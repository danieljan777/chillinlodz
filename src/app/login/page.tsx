import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { LoginForm } from "../../components/AuthForms";
import { getCurrentUser } from "../../lib/auth";

export const metadata: Metadata = {
  title: "Zaloguj się",
  description: "Zaloguj się do swojego konta Chill In Łódź",
  robots: { index: false, follow: false },
};

export default async function LoginPage() {
  // Zalogowany user nie powinien widzieć tej strony.
  const user = await getCurrentUser();
  if (user) redirect("/konto");

  return (
    <div className="pt-28 min-h-screen bg-neutral-50 pb-16">
      <div className="mx-auto max-w-md px-6 py-8">
        <div className="rounded-2xl bg-white border border-neutral-200 p-8 shadow-sm">
          <h1 className="text-3xl text-brand-dark mb-2">Zaloguj się</h1>
          <p className="text-sm text-neutral-500 mb-6">
            Witaj z powrotem! Zaloguj się żeby zobaczyć swoje vouchery i rezerwacje.
          </p>
          <LoginForm />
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
