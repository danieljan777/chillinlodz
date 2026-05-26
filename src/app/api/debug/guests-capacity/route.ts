import { NextResponse } from "next/server";
import { getListings } from "../../../../lib/hostify";

/**
 * TYMCZASOWY endpoint diagnostyczny — listuje wszystkie apartamenty z ich
 * maxGuests (person_capacity z Hostify) + bedrooms + bedy.
 *
 * Sprawdza dlaczego sekcja "Dla ekip" się nie pojawia — może żaden
 * apartament nie ma faktycznie maxGuests >= 8 w Hostify, mimo że
 * fizycznie się tam pomieści.
 *
 * Usuń po znalezieniu problemu.
 */
export async function GET() {
  try {
    const apartments = await getListings();

    const distribution = new Map<number, number>();
    for (const apt of apartments) {
      distribution.set(
        apt.maxGuests,
        (distribution.get(apt.maxGuests) ?? 0) + 1
      );
    }

    const sortedDistribution = Array.from(distribution.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([guests, count]) => ({
        maxGuests: guests,
        apartmentCount: count,
      }));

    const apartmentDetails = apartments
      .map((apt) => ({
        name: apt.name,
        slug: apt.slug,
        maxGuests: apt.maxGuests,
        bedrooms: apt.bedrooms,
        bathrooms: apt.bathrooms,
      }))
      .sort((a, b) => b.maxGuests - a.maxGuests);

    const crewEligible = apartments.filter((a) => a.maxGuests >= 8).length;
    const crewEligible6 = apartments.filter((a) => a.maxGuests >= 6).length;
    const crewEligible5 = apartments.filter((a) => a.maxGuests >= 5).length;

    return NextResponse.json({
      totalApartments: apartments.length,
      distribution: sortedDistribution,
      eligibleForCrew: {
        threshold_8: crewEligible,
        threshold_6: crewEligible6,
        threshold_5: crewEligible5,
      },
      allApartments: apartmentDetails,
    });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message },
      { status: 500 }
    );
  }
}
