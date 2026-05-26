import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center pt-20">
      <div className="text-center">
        <h1 className="text-6xl font-light text-brand-dark">404</h1>
        <p className="mt-4 text-neutral-500">
          Nie znaleźliśmy strony, której szukasz.
        </p>
        <Link
          href="/"
          className="mt-8 inline-block rounded-sm bg-brand-dark px-8 py-3 text-sm font-medium text-white transition-all hover:bg-neutral-700"
        >
          Wróć na stronę główną
        </Link>
      </div>
    </div>
  );
}
