import React from "react";

// Antarmuka properti navigasi tab
interface TabNavigationProps {
  tabs: Array<{
    id: string;
    label: string;
    badge?: number;
  }>;
  activeTab: string;
  onChange: (tabId: string) => void;
}

// Komponen navigasi tab reusable dengan dukungan lencana angka
export default function TabNavigation({ tabs, activeTab, onChange }: TabNavigationProps) {
  // Render deretan tab navigasi horizontal beserta lencana indikator jika tersedia
  return (
    <div
      className="flex gap-1 overflow-x-auto overscroll-x-contain border-b border-border sm:gap-2"
      role="tablist"
    >
      {tabs.map((tab) => {
        const isSelected = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onChange(tab.id)}
            className={`min-h-11 shrink-0 cursor-pointer whitespace-nowrap border-b-2 px-3.5 py-3 text-sm font-medium transition-colors sm:px-4 ${
              isSelected
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
            }`}
          >
            {tab.label}
            {tab.badge !== undefined && tab.badge > 0 && (
              <span className="ml-2 inline-flex items-center justify-center rounded-full bg-primary px-2 py-0.5 text-xs font-bold tabular-nums text-primary-foreground">
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
