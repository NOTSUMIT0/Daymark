import React from 'react';

interface MobileNavProps {
  activePage: string;
  onSelectPage: (page: string) => void;
  taskCount: number;
}

export function MobileNav({ activePage, onSelectPage, taskCount }: MobileNavProps) {
  const navItems = [
    {
      id: 'Today',
      label: 'Today',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      )
    },
    {
      id: 'Tasks',
      label: 'Tasks',
      badge: taskCount > 0 ? taskCount : undefined,
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points="9 11 12 14 22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      )
    },
    {
      id: 'Roadmaps',
      label: 'Roadmaps',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="6" cy="6" r="3" />
          <circle cx="18" cy="18" r="3" />
          <line x1="8.5" y1="8.5" x2="15.5" y2="15.5" />
          <polyline points="12 6 18 6 18 12" />
        </svg>
      )
    },
    {
      id: 'Notes',
      label: 'Notes',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      )
    },
    {
      id: 'Files',
      label: 'Files',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
        </svg>
      )
    },
    {
      id: 'Reports',
      label: 'Reports',
      icon: (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
      )
    }
  ];

  const activeIndex = navItems.findIndex(
    (item) => item.id.toLowerCase() === activePage.toLowerCase()
  );

  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
      <div className="mobile-nav-capsule">
        <div className="mobile-nav-track">
          <span
            className={`mobile-nav-slider ${activeIndex === -1 ? 'hidden' : ''}`}
            style={{
              width: `${100 / navItems.length}%`,
              transform: `translateX(${Math.max(0, activeIndex) * 100}%)`
            }}
            aria-hidden="true"
          />
          {navItems.map((item) => {
            const isActive = activePage.toLowerCase() === item.id.toLowerCase();
            return (
              <button
                key={item.id}
                type="button"
                className={`mobile-nav-btn ${isActive ? 'active' : ''}`}
                onClick={() => onSelectPage(item.id)}
                aria-label={item.label}
                title={item.label}
              >
                <div className="mobile-icon-wrapper">
                  {item.icon}
                  {item.badge !== undefined && <span className="mobile-nav-badge">{item.badge}</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
