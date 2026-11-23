"use client";

import { Menu } from "lucide-react";
import { useApp } from "@/contexts/AppContext";

interface TopNavbarProps {
  onMenuClick: () => void;
  title?: string;
  subtitle?: string;
}

export default function TopNavbar({ onMenuClick, title, subtitle }: TopNavbarProps) {
  const { user } = useApp();
  if (!user) return null;

  return (
    <header className="
      h-[60px] flex items-center justify-between px-6
      bg-white border-b border-gray-100 flex-shrink-0
      rounded-tl-[20px]
    ">
      {/* Left: hamburger (mobile) + page title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuClick}
          className="md:hidden w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 flex-shrink-0"
        >
          <Menu size={18} />
        </button>
        {title && (
          <div className="min-w-0">
            <h1 className="text-[15px] font-bold text-[#1a3353] leading-tight truncate">{title}</h1>
            {subtitle && (
              <p className="text-xs text-gray-400 hidden sm:block truncate mt-0.5">{subtitle}</p>
            )}
          </div>
        )}
      </div>

      {/* Right: avatar circle */}
      <div className="flex-shrink-0">
        <div className="w-9 h-9 rounded-full bg-[#1a3353] flex items-center justify-center text-white text-sm font-bold">
          {user.avatar.charAt(0)}
        </div>
      </div>
    </header>
  );
}
