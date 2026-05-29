import type { Metadata } from "next";
import Link from "next/link";
import {
  ChevronLeft,
  CalendarCheck,
  Clock,
  CreditCard,
  Home,
  UserCircle,
  MessageCircle,
} from "lucide-react";
import {
  FAQ_CATEGORIES,
  FAQ_FLAT,
  stripHtml,
  type FaqCategory,
} from "../../data/faq";

/**
 * Mapowanie icon name → lucide-react component.
 * Lazy import zaszkodziłby SSR; trzymamy w stałej mapie.
 */
const ICON_MAP = {
  CalendarCheck,
  Clock,
  CreditCard,
  Home,
  UserCircle,
  MessageCircle,
} as const;

export const metadata: Metadata = {
  title: "Często zadawane pytania — Chill In Łódź",
  description:
    "Odpowiedzi na najczęstsze pytania o rezerwację, check-in, płatności BLIK, " +
    "wcześniejsze meldowanie, zasady anulowania i faktury VAT — apartamenty Chill In Łódź.",
  alternates: {
    canonical: "https://chillinlodz.pl/faq",
  },
  openGraph: {
    title: "FAQ — Chill In Łódź",
    description:
      "15 odpowiedzi na najczęstsze pytania klientów: BLIK, Early check-in, " +
      "polityka anulowania, voucher -5% i więcej.",
    url: "https://chillinlodz.pl/faq",
    type: "website",
  },
};

/**
 * JSON-LD FAQPage schema dla Google rich snippets.
 * Wymagana flat lista pytań (nie zagnieżdżona z kategoriami).
 * `acceptedAnswer.text` musi być plain text (bez HTML) — stripujemy.
 */
function buildFaqJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": "https://chillinlodz.pl/faq#faqpage",
    url: "https://chillinlodz.pl/faq",
    name: "Często zadawane pytania — Chill In Łódź",
    inLanguage: "pl-PL",
    mainEntity: FAQ_FLAT.map((q) => ({
      "@type": "Question",
      name: q.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: stripHtml(q.answer),
      },
    })),
  };
}

export default function FaqPage() {
  const jsonLd = buildFaqJsonLd();

  return (
    <div className="pt-20 pb-16 bg-neutral-50/40 min-h-screen">
      {/* JSON-LD schema dla Google rich snippets */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Breadcrumb */}
      <div className="mx-auto max-w-4xl px-6 py-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-brand-dark transition-colors"
        >
          <ChevronLeft size={16} />
          Strona główna
        </Link>
      </div>

      {/* Header */}
      <div className="mx-auto max-w-4xl px-6 pt-2 pb-10">
        <h1 className="text-3xl md:text-4xl text-brand-dark mb-3">
          Często zadawane pytania
        </h1>
        <p className="text-neutral-600 leading-relaxed max-w-2xl">
          Wszystko co musisz wiedzieć o rezerwacji, check-in, płatnościach
          i zasadach anulowania. Jeśli nie znajdziesz odpowiedzi, napisz lub
          zadzwoń —{" "}
          <a
            href="tel:+48539997995"
            className="text-brand-dark font-medium hover:underline"
          >
            +48 539 997 995
          </a>
          .
        </p>
      </div>

      {/* Quick nav — kategorie */}
      <div className="mx-auto max-w-4xl px-6 mb-10">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {FAQ_CATEGORIES.map((cat) => {
            const Icon = ICON_MAP[cat.icon as keyof typeof ICON_MAP] ?? Home;
            return (
              <a
                key={cat.id}
                href={`#${cat.id}`}
                className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-4 hover:border-brand-dark hover:shadow-sm transition-all"
              >
                <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-neutral-100 text-brand-dark flex items-center justify-center">
                  <Icon size={18} strokeWidth={1.8} />
                </div>
                <span className="text-sm font-medium text-brand-dark leading-tight">
                  {cat.title}
                </span>
              </a>
            );
          })}
        </div>
      </div>

      {/* Kategorie z pytaniami */}
      <div className="mx-auto max-w-4xl px-6 space-y-12">
        {FAQ_CATEGORIES.map((cat) => (
          <FaqCategorySection key={cat.id} category={cat} />
        ))}
      </div>

      {/* CTA na dole */}
      <div className="mx-auto max-w-4xl px-6 mt-16">
        <div className="rounded-2xl bg-white border border-neutral-200 p-8 text-center">
          <h2 className="text-xl text-brand-dark mb-3">
            Nie znalazłeś odpowiedzi?
          </h2>
          <p className="text-sm text-neutral-600 mb-5 max-w-md mx-auto leading-relaxed">
            Skontaktuj się z nami — odpowiadamy w godzinach 8:00-22:00,
            7 dni w tygodniu.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <a
              href="tel:+48539997995"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-dark px-6 py-3 text-sm font-medium text-white hover:bg-neutral-700 transition-colors"
            >
              Zadzwoń: +48 539 997 995
            </a>
            <a
              href="mailto:kontakt@chillinlodz.pl"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-neutral-300 px-6 py-3 text-sm font-medium text-neutral-700 hover:border-brand-dark hover:text-brand-dark transition-colors"
            >
              kontakt@chillinlodz.pl
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Sekcja jednej kategorii — nagłówek + lista pytań w accordion.
 *
 * Używa native HTML `<details>/<summary>` zamiast custom React state:
 *   - Działa BEZ JavaScript (progressive enhancement)
 *   - SEO friendly — Google indeksuje całą treść (nawet collapsed)
 *   - A11y wbudowane (Enter/Space toggle, aria-expanded automatic)
 *   - Mniejszy bundle (zero state management)
 *
 * Anchor links per pytanie (`#question-id`) — pozwala link directly to one
 * Question (np. share, link z emaila confirmation).
 */
function FaqCategorySection({ category }: { category: FaqCategory }) {
  const Icon = ICON_MAP[category.icon as keyof typeof ICON_MAP] ?? Home;
  return (
    <section
      id={category.id}
      aria-labelledby={`${category.id}-heading`}
      className="scroll-mt-24"
    >
      <div className="flex items-center gap-3 mb-5">
        <div className="flex-shrink-0 w-9 h-9 rounded-lg bg-brand-dark/5 text-brand-dark flex items-center justify-center">
          <Icon size={18} strokeWidth={1.8} />
        </div>
        <h2
          id={`${category.id}-heading`}
          className="text-xl md:text-2xl text-brand-dark"
        >
          {category.title}
        </h2>
      </div>

      <div className="space-y-3">
        {category.questions.map((q) => (
          <details
            key={q.id}
            id={q.id}
            className="group rounded-xl bg-white border border-neutral-200 overflow-hidden hover:border-neutral-300 transition-colors scroll-mt-24"
          >
            <summary className="flex items-center justify-between gap-3 cursor-pointer p-5 list-none [&::-webkit-details-marker]:hidden">
              <span className="text-base font-medium text-brand-dark pr-4">
                {q.question}
              </span>
              <span
                className="flex-shrink-0 w-7 h-7 rounded-full bg-neutral-100 text-neutral-500 flex items-center justify-center text-xl leading-none transition-transform group-open:rotate-45"
                aria-hidden="true"
              >
                +
              </span>
            </summary>
            <div
              className="px-5 pb-5 -mt-1 text-sm text-neutral-700 leading-relaxed [&_a]:text-brand-dark [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:no-underline"
              dangerouslySetInnerHTML={{ __html: q.answer }}
            />
          </details>
        ))}
      </div>
    </section>
  );
}
