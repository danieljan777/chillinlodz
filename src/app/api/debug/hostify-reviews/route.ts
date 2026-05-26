import { NextResponse } from "next/server";

/**
 * TYMCZASOWY endpoint diagnostyczny — sprawdza jakie pola Hostify zwraca
 * w `/reviews`. Po naprawie field-mappingu w lib/hostify.ts ten plik
 * można usunąć.
 *
 * Bezpieczeństwo:
 *   - Zwraca TYLKO nazwy pól + typy, BEZ wartości (poza długością stringów).
 *   - Nikt nie wyciągnie z tego imion gości czy treści recenzji.
 *
 * Dostęp:
 *   https://chillinlodz.pl/api/debug/hostify-reviews
 */
export async function GET() {
  const apiKey = process.env.HOSTIFY_API_KEY;
  const apiUrl =
    process.env.HOSTIFY_API_URL || "https://api-rms.hostify.com";

  if (!apiKey) {
    return NextResponse.json(
      { error: "HOSTIFY_API_KEY missing" },
      { status: 500 }
    );
  }

  try {
    const res = await fetch(`${apiUrl}/reviews?per_page=3&page=1`, {
      headers: {
        "x-api-key": apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      const body = await res.text();
      return NextResponse.json(
        {
          error: `Hostify ${res.status}`,
          body: body.slice(0, 500),
        },
        { status: 502 }
      );
    }

    const data = (await res.json()) as {
      success?: boolean;
      reviews?: Record<string, unknown>[];
      total?: number;
    };

    const reviews = data.reviews || [];
    const first = reviews[0];

    if (!first) {
      return NextResponse.json({
        success: data.success,
        total: data.total,
        message: "Brak recenzji w odpowiedzi",
      });
    }

    // Generuj "schema" — nazwy pól + typy + długości stringów.
    // Bez wartości — chronimy prywatność gości.
    const schema = Object.fromEntries(
      Object.entries(first).map(([k, v]) => {
        if (v === null) return [k, "null"];
        if (typeof v === "string") {
          return [k, `string(len=${v.length})`];
        }
        if (typeof v === "number") return [k, "number"];
        if (typeof v === "boolean") return [k, "boolean"];
        if (Array.isArray(v)) return [k, `array(len=${v.length})`];
        if (typeof v === "object") {
          return [k, `object{${Object.keys(v).join(",")}}`];
        }
        return [k, typeof v];
      })
    );

    // Sprawdź ile z 3 zwróconych recenzji ma którekolwiek
    // z kandydatów na pole tekstowe.
    const textFieldCandidates = [
      "public_review",
      "comment",
      "review_text",
      "text",
      "review",
      "message",
      "description",
      "body",
      "content",
    ];
    const fieldCounts = Object.fromEntries(
      textFieldCandidates.map((field) => [
        field,
        reviews.filter((r) => {
          const v = r[field];
          return typeof v === "string" && v.length > 0;
        }).length,
      ])
    );

    return NextResponse.json({
      success: data.success,
      total: data.total,
      sampleSize: reviews.length,
      schemaOfFirstReview: schema,
      textFieldHits: fieldCounts,
    });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
