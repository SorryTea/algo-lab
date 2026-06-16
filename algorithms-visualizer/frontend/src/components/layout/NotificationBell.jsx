import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "../../lib/auth.jsx";
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from "../../lib/api.js";

const POLL_INTERVAL_MS = 30_000;

// Polish pluralization: chooses the right form by number.
function plural(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (n === 1) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function relativeTime(iso) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";

  const seconds = Math.floor((Date.now() - then) / 1000);
  if (seconds < 60) return "przed chwilą";

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} ${plural(minutes, "minutę", "minuty", "minut")} temu`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${plural(hours, "godzinę", "godziny", "godzin")} temu`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ${plural(days, "dzień", "dni", "dni")} temu`;

  return new Date(iso).toLocaleDateString("pl-PL", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function BellIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

export default function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  // Fetch on login + poll every 30s while authenticated.
  // (When logged out the component renders null, so stale state stays hidden.)
  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const load = () => {
      getNotifications()
        .then((data) => {
          if (cancelled) return;
          setNotifications(data.notifications ?? []);
          setUnreadCount(data.unreadCount ?? 0);
        })
        .catch(() => {
          // Silent: a transient failure shouldn't break the navbar.
        });
    };

    load();
    const id = setInterval(load, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [user]);

  // Close on outside click / Escape while open.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    function onKeyDown(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!user) return null;

  const handleItemClick = (n) => {
    if (!n.isRead) {
      // Optimistic update, then fire-and-forget.
      setNotifications((prev) =>
        prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      markNotificationRead(n.id).catch(() => {});
    }
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  const handleMarkAll = () => {
    if (unreadCount === 0) return;
    setNotifications((prev) => prev.map((x) => ({ ...x, isRead: true })));
    setUnreadCount(0);
    markAllNotificationsRead().catch(() => {});
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Powiadomienia"
        aria-haspopup="true"
        aria-expanded={open}
        title="Powiadomienia"
        className="relative p-2 rounded-md text-obsidian-muted hover:bg-obsidian-elevated hover:text-obsidian-text transition-colors"
      >
        <BellIcon />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-violet-600 text-white text-[10px] leading-none font-semibold flex items-center justify-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-obsidian-border bg-obsidian-surface shadow-xl z-50 overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-obsidian-border">
            <span className="text-sm font-semibold text-obsidian-text">Powiadomienia</span>
            {unreadCount > 0 && (
              <span className="text-xs text-violet-400 font-medium">{unreadCount}</span>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-obsidian-muted">
                Brak powiadomień
              </p>
            ) : (
              <ul>
                {notifications.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => handleItemClick(n)}
                      className={`w-full text-left px-4 py-3 border-b border-obsidian-border last:border-b-0 transition-colors hover:bg-obsidian-elevated ${
                        n.isRead ? "" : "bg-violet-600/10"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <span
                          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                            n.isRead ? "bg-transparent" : "bg-violet-500"
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-obsidian-text break-words">{n.message}</p>
                          <p className="mt-0.5 text-xs text-obsidian-muted">
                            {relativeTime(n.createdAt)}
                          </p>
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {notifications.length > 0 && (
            <button
              type="button"
              onClick={handleMarkAll}
              disabled={unreadCount === 0}
              className="w-full px-4 py-2.5 text-sm font-medium text-violet-400 border-t border-obsidian-border hover:bg-obsidian-elevated transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
            >
              Oznacz wszystkie jako przeczytane
            </button>
          )}
        </div>
      )}
    </div>
  );
}
