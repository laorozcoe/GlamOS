"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import {
  HELP_CATEGORIES,
  HELP_GUIDES,
  QUICK_START_CHECKLIST,
  type HelpCategory,
} from "@/lib/helpKnowledge";
import { useBusiness } from "@/context/BusinessContext";
import {
  Search,
  X,
  ArrowUpRight,
  CheckSquare,
  Square,
  BookOpen,
  Sparkles,
} from "lucide-react";

export default function AyudaClient() {
  const business = useBusiness();
  const [search, setSearch] = useState("");
  const [activeCat, setActiveCat] = useState<HelpCategory | "ALL">("ALL");
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  const storageKey = `glamos_quickstart_${business?.slug || "default"}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) setCheckedIds(JSON.parse(raw));
    } catch {}
  }, [storageKey]);

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const filteredGuides = useMemo(() => {
    const q = search.trim().toLowerCase();
    return HELP_GUIDES.filter((g) => {
      if (activeCat !== "ALL" && g.category !== activeCat) return false;
      if (!q) return true;
      const blob = `${g.title} ${g.summary} ${g.keywords.join(" ")} ${g.steps.join(" ")}`.toLowerCase();
      return blob.includes(q);
    });
  }, [search, activeCat]);

  const completedCount = checkedIds.length;
  const totalCheck = QUICK_START_CHECKLIST.length;

  return (
    <PageShell
      title="Centro de Ayuda y Manual"
      description="Guías paso a paso y soluciones rápidas para operar tu salón sin trabas."
    >
      <div className="space-y-6">
        {/* Checklist de arranque rápido */}
        <section className="rounded-2xl border border-brand-200/70 bg-brand-50/40 p-4 sm:p-5 dark:border-brand-800/40 dark:bg-brand-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-brand-600 dark:text-brand-400" />
              <h2 className="text-sm sm:text-base font-extrabold text-gray-900 dark:text-white">
                Checklist de Arranque Rápido
              </h2>
            </div>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-brand-700 border border-brand-200 dark:bg-gray-900 dark:text-brand-300 dark:border-brand-800">
              {completedCount}/{totalCheck} listos
            </span>
          </div>

          <div className="space-y-2">
            {QUICK_START_CHECKLIST.map((item) => {
              const done = checkedIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-gray-200/80 bg-white px-3.5 py-2.5 dark:border-gray-800 dark:bg-gray-900"
                >
                  <button
                    type="button"
                    onClick={() => toggleCheck(item.id)}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    {done ? (
                      <CheckSquare size={18} className="text-emerald-600 shrink-0" />
                    ) : (
                      <Square size={18} className="text-gray-400 shrink-0" />
                    )}
                    <span
                      className={`text-xs sm:text-sm ${
                        done
                          ? "line-through text-gray-400"
                          : "font-medium text-gray-800 dark:text-gray-200"
                      }`}
                    >
                      {item.label}
                    </span>
                  </button>
                  <Link
                    href={item.href}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200"
                  >
                    Ir
                    <ArrowUpRight size={12} />
                  </Link>
                </div>
              );
            })}
          </div>
        </section>

        {/* Buscador y categorías */}
        <div className="space-y-3">
          <div className="relative max-w-lg">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar duda (ej. terminal dormida, copropietarias, QR, retoques)..."
              className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-10 pr-9 text-sm text-gray-900 placeholder:text-gray-400 focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-gray-400 hover:text-gray-600"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCat("ALL")}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                activeCat === "ALL"
                  ? "bg-brand-600 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
              }`}
            >
              Todas ({HELP_GUIDES.length})
            </button>
            {HELP_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCat(cat)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  activeCat === cat
                    ? "bg-brand-600 text-white"
                    : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Guías paso a paso */}
        {filteredGuides.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center dark:border-gray-800 dark:bg-gray-900">
            <BookOpen className="mx-auto mb-2 h-8 w-8 text-gray-300" />
            <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">
              No hay guías con &quot;{search}&quot;
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Prueba con otra palabra o usa el botón flotante <strong>Asistente IA</strong> abajo a la derecha.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredGuides.map((g) => (
              <article
                key={g.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-5 shadow-xs dark:border-gray-800 dark:bg-gray-900"
              >
                <div className="space-y-2.5">
                  <span className="inline-block rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                    {g.category}
                  </span>
                  <h3 className="text-base font-extrabold text-gray-900 dark:text-white">
                    {g.title}
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">{g.summary}</p>
                  <ol className="space-y-1.5 pt-1 text-xs sm:text-sm text-gray-700 dark:text-gray-300 list-decimal list-inside">
                    {g.steps.map((s, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {s}
                      </li>
                    ))}
                  </ol>
                </div>

                {g.actionHref && g.actionLabel && (
                  <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
                    <Link
                      href={g.actionHref}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-50 px-3.5 py-2 text-xs font-bold text-brand-700 hover:bg-brand-100 dark:bg-brand-950/40 dark:text-brand-300"
                    >
                      {g.actionLabel}
                      <ArrowUpRight size={14} />
                    </Link>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </PageShell>
  );
}
