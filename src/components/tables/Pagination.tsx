import Label from "../form/Label";
import { ChevronLeft, ChevronRight } from "lucide-react";

type PaginationProps = {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
};

const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  onPageChange,
}) => {
  const safeTotal = Math.max(1, totalPages);
  const windowSize = Math.min(3, safeTotal);
  const startPage = Math.max(1, Math.min(currentPage - 1, safeTotal - windowSize + 1));
  const pagesAroundCurrent = Array.from(
    { length: windowSize },
    (_, i) => startPage + i
  );

  return (
    <div className="flex w-full sm:w-auto items-center justify-between sm:justify-end gap-1.5 sm:gap-2">
      <button
        type="button"
        onClick={() => onPageChange(currentPage - 1)}
        disabled={currentPage <= 1}
        aria-label="Página anterior"
        className="flex h-10 items-center justify-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 sm:px-3.5 text-sm font-medium text-gray-700 shadow-theme-xs hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
      >
        <ChevronLeft className="h-4 w-4 sm:hidden" />
        <span className="hidden sm:inline">Anterior</span>
      </button>

      {/* Indicador compacto en móvil (< sm) para cero desborde horizontal */}
      <span className="text-xs font-semibold text-gray-600 dark:text-gray-300 tabular-nums sm:hidden">
        Pág. {currentPage} / {safeTotal}
      </span>

      {/* Botones numéricos en tablet/desktop */}
      <div className="hidden sm:flex items-center gap-1.5">
        {startPage > 1 && <Label className="px-1.5 mb-0">...</Label>}
        {pagesAroundCurrent.map((page) => (
          <button
            type="button"
            key={page}
            onClick={() => onPageChange(page)}
            className={`flex h-10 w-10 items-center justify-center rounded-lg text-sm font-medium transition-colors ${
              currentPage === page
                ? "bg-brand-500 text-white"
                : "text-gray-700 hover:bg-brand-500/10 hover:text-brand-500 dark:text-gray-300 dark:hover:text-brand-400"
            }`}
          >
            {page}
          </button>
        ))}
        {startPage + windowSize - 1 < safeTotal && <Label className="px-1.5 mb-0">...</Label>}
      </div>

      <button
        type="button"
        onClick={() => onPageChange(currentPage + 1)}
        disabled={currentPage >= safeTotal}
        aria-label="Página siguiente"
        className="flex h-10 items-center justify-center gap-1 rounded-lg border border-gray-300 bg-white px-2.5 sm:px-3.5 text-sm font-medium text-gray-700 shadow-theme-xs hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-white/5"
      >
        <span className="hidden sm:inline">Siguiente</span>
        <ChevronRight className="h-4 w-4 sm:hidden" />
      </button>
    </div>
  );
};

export default Pagination;
