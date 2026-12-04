"use client";
import React, { useState } from "react";
import { Dropdown } from "../ui/dropdown/Dropdown";
import { DropdownItem } from "../ui/dropdown/DropdownItem";
import { authClient } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { useTheme } from "@/context/ThemeContext";
import { HelpCircle, LogOut, Moon, Sun } from "lucide-react";

export default function UserDropdown() {
  const { data: session } = authClient.useSession();
  const { theme, toggleTheme } = useTheme();
  const [isOpen, setIsOpen] = useState(false);

  const router = useRouter();

  function toggleDropdown(e: React.MouseEvent<HTMLButtonElement, MouseEvent>) {
    e.stopPropagation();
    setIsOpen((prev) => !prev);
  }

  function closeDropdown() {
    setIsOpen(false);
  }

  const handleSignOuth = async () => {
    await authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          router.push("/signin");
        },
      },
    });
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggleDropdown}
        className="flex items-center text-gray-700 dark:text-gray-300 dropdown-toggle rounded-xl px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
      >
        <span className="block mr-1 max-w-[130px] sm:max-w-none truncate font-medium text-theme-sm">
          {session?.user?.name}
        </span>

        <svg
          className={`stroke-gray-500 dark:stroke-gray-400 shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
          width="18"
          height="20"
          viewBox="0 0 18 20"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M4.3125 8.65625L9 13.3437L13.6875 8.65625"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <Dropdown
        isOpen={isOpen}
        onClose={closeDropdown}
        className="absolute right-0 mt-[14px] flex w-[260px] flex-col rounded-2xl border border-gray-200 bg-white p-3 shadow-theme-lg dark:border-gray-800 dark:bg-gray-dark"
      >
        <div className="pb-3 border-b border-gray-200 dark:border-gray-800">
          <span className="block font-semibold text-gray-800 text-theme-sm dark:text-white/90 truncate">
            {session?.user?.name}
          </span>
          <span className="mt-0.5 block text-theme-xs text-gray-500 dark:text-gray-400 truncate">
            {session?.user?.email}
          </span>
        </div>

        <ul className="flex flex-col gap-1 py-2.5 border-b border-gray-200 dark:border-gray-800">
          <li>
            <button
              type="button"
              onClick={toggleTheme}
              className="flex w-full items-center justify-between gap-3 px-3 py-2 font-medium text-gray-700 rounded-lg text-theme-sm hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/5 dark:hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2.5">
                {theme === "dark" ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-gray-500 dark:text-gray-400" />
                )}
                <span>Tema</span>
              </span>
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                {theme === "dark" ? "Oscuro" : "Claro"}
              </span>
            </button>
          </li>

          <li>
            <DropdownItem
              onItemClick={closeDropdown}
              tag="a"
              href="/ayuda"
              className="flex items-center gap-2.5 px-3 py-2 font-medium text-gray-700 rounded-lg text-theme-sm hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-white/5 dark:hover:text-white transition-colors"
            >
              <HelpCircle className="w-4 h-4 text-gray-500 dark:text-gray-400" />
              <span>Centro de Ayuda</span>
            </DropdownItem>
          </li>
        </ul>

        <button
          type="button"
          onClick={handleSignOuth}
          className="flex items-center gap-2.5 px-3 py-2 mt-2 font-medium text-gray-700 rounded-lg text-theme-sm hover:bg-red-50 hover:text-red-600 dark:text-gray-300 dark:hover:bg-red-950/30 dark:hover:text-red-400 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Cerrar Sesión</span>
        </button>
      </Dropdown>
    </div>
  );
}
