"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

interface DescriptionProps {
  text: string;
  /** Liczba linii widocznych przed kliknięciem "Czytaj więcej". Default: 5. */
  maxLines?: number;
}

/**
 * "Read more / less" wrapper na opis tekstowy.
 *
 * Działanie:
 *   - Domyślnie tekst jest obcięty do `maxLines` linii (CSS line-clamp).
 *   - Po hydracji JS mierzy czy faktycznie się obcina (scrollHeight vs
 *     clientHeight). Jeśli nie — przycisk się NIE pokazuje (krótkie
 *     opisy nie potrzebują toggle'a).
 *   - Klik "Czytaj więcej" → pokazuje pełny tekst + zmienia label na
 *     "Pokaż mniej".
 *
 * Whitespace `whitespace-pre-line` zachowuje akapity — Hostify zwraca
 * description z \n między akapitami, chcemy je widzieć.
 */
export function Description({ text, maxLines = 5 }: DescriptionProps) {
  const [expanded, setExpanded] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Mierz w stanie "collapsed" — jeśli treść jest wyższa niż widoczna
    // ramka, znaczy że obcinamy.
    const wasExpanded = expanded;
    if (wasExpanded) return; // nie mierz w trakcie expanded

    // +1 px tolerancji na sub-pixel rounding w niektórych przeglądarkach
    setHasOverflow(el.scrollHeight > el.clientHeight + 1);
  }, [text, maxLines, expanded]);

  return (
    <div>
      <p
        ref={ref}
        className="text-neutral-600 leading-relaxed whitespace-pre-line"
        style={
          !expanded
            ? {
                display: "-webkit-box",
                WebkitLineClamp: maxLines,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }
            : undefined
        }
      >
        {text}
      </p>
      {hasOverflow && (
        <button
          type="button"
          onClick={() => setExpanded((s) => !s)}
          className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-dark hover:text-brand-warm transition-colors underline underline-offset-4"
          aria-expanded={expanded}
        >
          {expanded ? "Pokaż mniej" : "Czytaj więcej"}
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      )}
    </div>
  );
}
