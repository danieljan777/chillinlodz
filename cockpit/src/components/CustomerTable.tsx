"use client";

import { useState, useMemo } from "react";
import { Search, Smartphone, Mail, MailX, PhoneOff } from "lucide-react";
import type { Customer } from "@/lib/customers";
import { prettyPhone } from "@/lib/phone";

type FilterMode = "all" | "smsable" | "email" | "both";

interface Props {
  customers: Customer[];
  brandKey: string;
}

const PAGE_SIZE = 50;

export function CustomerTable({ customers, brandKey }: Props) {
  const [filter, setFilter] = useState<FilterMode>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (filter === "smsable" && !c.isPolishMobile) return false;
      if (filter === "email" && !c.email) return false;
      if (filter === "both" && !(c.isPolishMobile && c.email)) return false;
      if (q) {
        const haystack = [
          c.firstName,
          c.lastName,
          c.email,
          c.phoneNormalized,
          c.phoneRaw,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [customers, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const paginated = filtered.slice(
    safePage * PAGE_SIZE,
    (safePage + 1) * PAGE_SIZE
  );

  const exportUrl = `/api/customers/export?brand=${brandKey}&filter=${filter}`;

  return (
    <section className="rounded-2xl bg-white border border-cockpit-200 overflow-hidden">
      {/* Toolbar */}
      <div className="border-b border-cockpit-100 p-4 flex flex-col md:flex-row md:items-center gap-3 justify-between">
        <div className="flex items-center gap-1 bg-cockpit-100 rounded-lg p-1 self-start">
          <FilterChip
            current={filter}
            value="all"
            onClick={setFilter}
            count={customers.length}
          >
            Wszyscy
          </FilterChip>
          <FilterChip
            current={filter}
            value="smsable"
            onClick={setFilter}
            count={customers.filter((c) => c.isPolishMobile).length}
          >
            <Smartphone size={12} className="inline mr-1" />
            SMS-owalni
          </FilterChip>
          <FilterChip
            current={filter}
            value="email"
            onClick={setFilter}
            count={customers.filter((c) => c.email).length}
          >
            <Mail size={12} className="inline mr-1" />
            Z emailem
          </FilterChip>
          <FilterChip
            current={filter}
            value="both"
            onClick={setFilter}
            count={customers.filter((c) => c.isPolishMobile && c.email).length}
          >
            Oba
          </FilterChip>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-cockpit-400"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Szukaj imienia, telefonu, emaila…"
              className="rounded-lg border border-cockpit-300 pl-8 pr-3 py-1.5 text-sm w-64 outline-none focus:border-accent"
            />
          </div>
          <a
            href={exportUrl}
            className="rounded-lg border border-cockpit-300 hover:border-cockpit-500 px-3 py-1.5 text-sm font-medium text-cockpit-700"
          >
            Eksport CSV
          </a>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-cockpit-50 text-xs uppercase font-semibold text-cockpit-500 tracking-wider">
            <tr>
              <th className="text-left px-4 py-3">Imię i nazwisko</th>
              <th className="text-left px-4 py-3">Telefon</th>
              <th className="text-left px-4 py-3">Email</th>
              <th className="text-right px-4 py-3">Pobyty</th>
              <th className="text-right px-4 py-3">Wydane (PLN)</th>
              <th className="text-left px-4 py-3">Ostatni pobyt</th>
            </tr>
          </thead>
          <tbody>
            {paginated.length === 0 && (
              <tr>
                <td colSpan={6} className="text-center py-12 text-cockpit-400">
                  Brak klientów pasujących do tych filtrów
                </td>
              </tr>
            )}
            {paginated.map((c) => (
              <tr
                key={c.key}
                className="border-t border-cockpit-100 hover:bg-cockpit-50/50 transition"
              >
                <td className="px-4 py-3">
                  <div className="font-medium text-cockpit-900">
                    {c.firstName} {c.lastName}
                  </div>
                  {c.sources.length > 0 && (
                    <div className="text-xs text-cockpit-400 mt-0.5">
                      {c.sources.slice(0, 2).join(" · ")}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 font-mono">
                  {c.phoneNormalized ? (
                    <span
                      className={
                        c.isPolishMobile ? "text-cockpit-900" : "text-cockpit-400"
                      }
                    >
                      {prettyPhone(c.phoneNormalized)}
                      {!c.isPolishMobile && (
                        <span className="ml-1 text-xs">(non-PL)</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-cockpit-300 inline-flex items-center gap-1">
                      <PhoneOff size={12} />
                      brak
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {c.email ? (
                    <span className="text-cockpit-700">{c.email}</span>
                  ) : (
                    <span className="text-cockpit-300 inline-flex items-center gap-1">
                      <MailX size={12} />
                      brak
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {c.reservationCount}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {Math.round(c.totalSpent)}
                </td>
                <td className="px-4 py-3 text-cockpit-500">
                  {c.lastStay || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="border-t border-cockpit-100 px-4 py-3 flex items-center justify-between text-sm text-cockpit-500">
          <span>
            {filtered.length} klientów · strona {safePage + 1} z {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={safePage === 0}
              className="rounded-md border border-cockpit-300 px-3 py-1 text-xs disabled:opacity-30"
            >
              ← Poprzednia
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={safePage >= totalPages - 1}
              className="rounded-md border border-cockpit-300 px-3 py-1 text-xs disabled:opacity-30"
            >
              Następna →
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function FilterChip<T extends string>({
  current,
  value,
  onClick,
  count,
  children,
}: {
  current: T;
  value: T;
  onClick: (v: T) => void;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={() => onClick(value)}
      className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
        value === current
          ? "bg-white text-cockpit-900 shadow-sm"
          : "text-cockpit-600 hover:text-cockpit-900"
      }`}
    >
      {children}
      <span className="ml-1 text-cockpit-400">({count})</span>
    </button>
  );
}
