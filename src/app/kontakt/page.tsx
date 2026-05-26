import type { Metadata } from "next";
import { Phone, Mail, MapPin, Clock } from "lucide-react";
import ContactForm from "../../components/ContactForm";

export const metadata: Metadata = {
  title: "Kontakt",
  description:
    "Skontaktuj się z Chill In Łódź — telefon, email, adres siedziby. Czynne pn-pt 9-18, sob-nd 10-16. Odpowiadamy w ciągu 24h.",
  alternates: {
    canonical: "https://chillinlodz.pl/kontakt",
  },
};

// JSON-LD: ContactPage + LocalBusiness — to jest NAJWAŻNIEJSZA strona dla
// Local SEO i Google Maps Knowledge Panel. ContactPoint z hreflang
// `availableLanguage` mówi Google że obsługujemy klientów polsko- i
// anglojęzycznych (zgodne z planowaną wersją EN).
const contactPageJsonLd = {
  "@context": "https://schema.org",
  "@type": "ContactPage",
  "@id": "https://chillinlodz.pl/kontakt#contactpage",
  url: "https://chillinlodz.pl/kontakt",
  name: "Kontakt — Chill In Łódź",
  description:
    "Strona kontaktowa Chill In Łódź. Telefon, email, formularz kontaktowy, adres siedziby.",
  mainEntity: {
    "@type": "LodgingBusiness",
    "@id": "https://chillinlodz.pl/#business",
    name: "Chill In Łódź",
    telephone: "+48-539-997-995",
    email: "kontakt@chillinlodz.pl",
    address: {
      "@type": "PostalAddress",
      streetAddress: "ul. Zygmunta Lorentza 4 lok. 19",
      addressLocality: "Łódź",
      postalCode: "91-083",
      addressRegion: "łódzkie",
      addressCountry: "PL",
    },
    contactPoint: [
      {
        "@type": "ContactPoint",
        telephone: "+48-539-997-995",
        contactType: "customer service",
        areaServed: "PL",
        availableLanguage: ["Polish", "English"],
      },
      {
        "@type": "ContactPoint",
        email: "kontakt@chillinlodz.pl",
        contactType: "customer support",
        areaServed: "PL",
        availableLanguage: ["Polish", "English"],
      },
    ],
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
        opens: "09:00",
        closes: "18:00",
      },
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Saturday", "Sunday"],
        opens: "10:00",
        closes: "16:00",
      },
    ],
  },
};

export default function KontaktPage() {
  return (
    <div className="pt-20">
      {/* JSON-LD ContactPage + LocalBusiness — Krok 8 audytu SEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(contactPageJsonLd),
        }}
      />
      <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
          {/* Left — Info */}
          <div>
            <h1 className="text-3xl md:text-4xl text-brand-dark">
              Skontaktuj się z nami
            </h1>
            <p className="mt-4 text-neutral-500 leading-relaxed">
              Masz pytania dotyczące naszych apartamentów lub chcesz dokonać
              rezerwacji? Jesteśmy do Twojej dyspozycji.
            </p>

            <div className="mt-10 space-y-6">
              <div className="flex items-start gap-4">
                <Phone
                  size={20}
                  className="text-brand-warm mt-0.5 flex-shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-medium text-neutral-800">
                    Telefon
                  </p>
                  <a
                    href="tel:+48539997995"
                    className="text-sm text-neutral-500 hover:text-brand-dark"
                  >
                    +48 539 997 995
                  </a>
                </div>
              </div>
              <div className="flex items-start gap-4">
                <Mail
                  size={20}
                  className="text-brand-warm mt-0.5 flex-shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-medium text-neutral-800">
                    Email
                  </p>
                  <a
                    href="mailto:kontakt@chillinlodz.pl"
                    className="text-sm text-neutral-500 hover:text-brand-dark"
                  >
                    kontakt@chillinlodz.pl
                  </a>
                </div>
              </div>
              <div className="flex items-start gap-4">
                <MapPin
                  size={20}
                  className="text-brand-warm mt-0.5 flex-shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-medium text-neutral-800">
                    Firma
                  </p>
                  <p className="text-sm text-neutral-500">
                    Chill In Łódź sp. z o.o.
                    <br />
                    NIP: 727-289-52-10
                    <br />
                    ul. Zygmunta Lorentza 4 lok. 19
                    <br />
                    91-083 Łódź
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-4">
                <Clock
                  size={20}
                  className="text-brand-warm mt-0.5 flex-shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-medium text-neutral-800">
                    Godziny kontaktu
                  </p>
                  <p className="text-sm text-neutral-500">
                    Pon–Pt: 9:00–18:00
                    <br />
                    Sob–Nd: 10:00–16:00
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right — Form (client component) */}
          <div>
            <ContactForm />
          </div>
        </div>
      </div>
    </div>
  );
}
