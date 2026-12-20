import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { LogOut, Menu, X } from "lucide-react";
import { useAuth } from "../lib/auth";
import { NotificationBell } from "./NotificationBell";
import { ThemeToggle } from "./ThemeToggle";

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setOpen(false);
    navigate("/");
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `px-3.5 py-1.5 rounded-full text-sm font-extrabold border-2 transition-all ${
      isActive
        ? "bg-fl-forest text-fl-cream border-[var(--border-ink)] shadow-fl-sm"
        : "border-transparent text-[var(--text-main)] hover:border-[var(--border-ink)] hover:bg-[var(--surface-sage)]"
    }`;

  return (
    <header className="sticky top-0 z-30 border-b-2.5 border-[var(--border-ink)] bg-[var(--surface-bg)]/95 backdrop-blur">
      <div className="max-w-[1240px] mx-auto px-6 h-[72px] flex items-center justify-between gap-4">
        <Link
          to={user ? (user.role === "DONOR" ? "/donor" : "/ngo") : "/"}
          className="flex items-center gap-2.5 text-[var(--text-main)]"
        >
          <i className="fl-logo-ring" aria-hidden="true" />
          <span className="fl-heading text-[30px] tracking-normal">
            FoodLoop
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-1.5">
          {user?.role === "DONOR" && (
            <>
              <NavLink to="/donor" end className={navLinkClass}>
                Dashboard
              </NavLink>
              <NavLink to="/donor/new" className={navLinkClass}>
                New Listing
              </NavLink>
            </>
          )}
          {user?.role === "NGO" && (
            <>
              <NavLink to="/ngo" end className={navLinkClass}>
                Live Feed
              </NavLink>
              <NavLink to="/ngo/reservations" className={navLinkClass}>
                My Reservations
              </NavLink>
            </>
          )}
          <NavLink to="/impact" className={navLinkClass}>
            Impact
          </NavLink>
        </nav>

        <div className="hidden md:flex items-center gap-2.5">
          <ThemeToggle />
          {user ? (
            <>
              <NotificationBell />
              <div className="pl-2.5 flex items-center gap-2.5 border-l-2 border-[var(--border-ink)]/30">
                <Link
                  to={user.role === "DONOR" ? "/donor" : "/ngo"}
                  className="text-right leading-tight hover:opacity-80"
                >
                  <div className="text-xs font-extrabold text-[var(--text-main)]">
                    {user.name}
                  </div>
                  <div className="text-[11px] font-bold uppercase tracking-wide text-fl-forest dark:text-fl-sage">
                    {user.role}
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Log out"
                  aria-label="Log out"
                  className="p-2 rounded-full border-2 border-[var(--border-ink)] bg-[var(--surface-card)] text-[var(--text-main)] hover:bg-fl-urgent hover:text-white transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2.5">
              <Link
                to="/login?role=DONOR"
                className="fl-btn fl-btn-cream fl-btn-sm"
              >
                Donor login
              </Link>
              <Link to="/login?role=NGO" className="fl-btn fl-btn-sm">
                NGO login
              </Link>
            </div>
          )}
        </div>

        <div className="flex md:hidden items-center gap-2">
          <ThemeToggle />
          {user && <NotificationBell />}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="p-2 rounded-full border-2 border-[var(--border-ink)] bg-[var(--surface-card)] text-[var(--text-main)]"
            aria-label="Toggle menu"
          >
            {open ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="md:hidden border-t-2.5 border-[var(--border-ink)] bg-[var(--surface-bg)] px-6 py-4 space-y-2">
          <div className="flex flex-col gap-1.5">
            {user?.role === "DONOR" && (
              <>
                <NavLink
                  to="/donor"
                  end
                  onClick={() => setOpen(false)}
                  className={navLinkClass}
                >
                  Dashboard
                </NavLink>
                <NavLink
                  to="/donor/new"
                  onClick={() => setOpen(false)}
                  className={navLinkClass}
                >
                  New Listing
                </NavLink>
              </>
            )}
            {user?.role === "NGO" && (
              <>
                <NavLink
                  to="/ngo"
                  end
                  onClick={() => setOpen(false)}
                  className={navLinkClass}
                >
                  Live Feed
                </NavLink>
                <NavLink
                  to="/ngo/reservations"
                  onClick={() => setOpen(false)}
                  className={navLinkClass}
                >
                  My Reservations
                </NavLink>
              </>
            )}
            <NavLink
              to="/impact"
              onClick={() => setOpen(false)}
              className={navLinkClass}
            >
              Impact
            </NavLink>
          </div>
          <div className="pt-3 border-t-2 border-[var(--border-ink)]/20 flex items-center justify-between">
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-2 text-sm text-fl-urgent font-extrabold py-1"
              >
                <LogOut className="w-4 h-4" /> Log out ({user.name})
              </button>
            ) : (
              <div className="flex gap-2.5 w-full">
                <Link
                  to="/login?role=DONOR"
                  onClick={() => setOpen(false)}
                  className="fl-btn fl-btn-cream fl-btn-sm flex-1"
                >
                  Donor login
                </Link>
                <Link
                  to="/login?role=NGO"
                  onClick={() => setOpen(false)}
                  className="fl-btn fl-btn-sm flex-1"
                >
                  NGO login
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
