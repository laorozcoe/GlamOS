"use client";
import type React from "react";
import { useEffect, useRef } from "react";
import { twMerge } from "tailwind-merge";

interface DropdownProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}

export const Dropdown: React.FC<DropdownProps> = ({
  isOpen,
  onClose,
  children,
  className = "",
}) => {
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target || !dropdownRef.current) return;
      // Solo ignorar clics dentro de ESTE dropdown o su propio contenedor padre (su botón toggle).
      // Así al abrir otro dropdown del header (ej. Usuario vs Avisos), el anterior se cierra solo.
      const ownerContainer = dropdownRef.current.parentElement;
      if (
        !dropdownRef.current.contains(target) &&
        !(ownerContainer && ownerContainer.contains(target))
      ) {
        onClose();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [onClose]);

  if (!isOpen) return null;

  return (
    <div
      ref={dropdownRef}
      className={twMerge(
        "absolute z-50 right-0 mt-2 rounded-xl border border-gray-200 bg-white shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark",
        className
      )}
    >
      {children}
    </div>
  );
};
