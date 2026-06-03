import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getCurrentUser } from "../../../lib/auth";
import ProfileForms from "./ProfileForms";

export const metadata: Metadata = {
  title: "Dane kontaktowe",
  robots: { index: false, follow: false },
};

export default async function DanePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="pt-24 min-h-screen bg-neutral-50 pb-16">
      <div className="mx-auto max-w-2xl px-6 py-8 lg:px-8">
        <Link
          href="/konto"
          className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-brand-dark transition-colors mb-6"
        >
          <ChevronLeft size={16} />
          Moje konto
        </Link>

        <h1 className="text-3xl md:text-4xl text-brand-dark mb-2">
          Dane kontaktowe
        </h1>
        <p className="text-neutral-500 mb-10">
          Zaktualizuj swoje dane osobowe i hasło.
        </p>

        <ProfileForms
          initialFirstName={user.firstName}
          initialLastName={user.lastName}
          initialPhone={user.phone ?? ""}
          email={user.email}
        />
      </div>
    </div>
  );
}
