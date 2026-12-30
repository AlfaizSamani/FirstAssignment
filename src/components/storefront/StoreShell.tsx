import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Menu, Search, ShoppingBag, UserRound, X } from "lucide-react";
import { useState } from "react";

import { useAuth } from "@/hooks/use-auth";
import { useCart } from "@/hooks/use-cart";
import { useHydrated } from "@/hooks/use-hydrated";

export function StoreHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, isAdmin, signOut } = useAuth();
  const cart = useCart();
  const hydrated = useHydrated();
  const count = hydrated ? (cart.data?.item_count ?? 0) : 0;
  const visibleUser = hydrated ? user : null;
  const visibleIsAdmin = hydrated ? isAdmin : false;
  const bagLabel =
    count === 0
      ? "Shopping bag, empty"
      : `Shopping bag, ${count} ${count === 1 ? "item" : "items"}`;
  const close = () => setMenuOpen(false);

  return (
    <>
      <div className="ticker-bar">
        <p>A thoughtful edit of everyday technology.</p>
        <span>Home · Work · Play</span>
      </div>
      <header className="store-header">
        <Link className="wordmark" to="/" aria-label="First Assignment home">
          <span className="wordmark-monogram" aria-hidden="true">
            FA
          </span>
          <span className="wordmark-type">
            FIRST
            <br />
            ASSIGNMENT
          </span>
        </Link>

        <nav className="desktop-nav" aria-label="Main navigation">
          <Link to="/">Home</Link>
          <Link to="/shop">Shop all</Link>
          <Link to="/" hash="popular-categories">
            Categories
          </Link>
          <Link to="/" hash="new-arrivals">
            New arrivals
          </Link>
          {visibleIsAdmin && <Link to="/admin">Manage products</Link>}
        </nav>

        <div className="header-actions">
          <Link className="header-icon" to="/shop" aria-label="Search products">
            <Search size={18} strokeWidth={1.6} aria-hidden="true" />
          </Link>
          {visibleUser ? (
            <>
              <Link className="header-account" to="/account/orders">
                Orders <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
              <button
                className="header-account header-signout"
                type="button"
                onClick={() => void signOut()}
              >
                Sign out
              </button>
            </>
          ) : (
            <Link className="header-icon" to="/auth" aria-label="Account">
              <UserRound size={18} strokeWidth={1.6} aria-hidden="true" />
            </Link>
          )}
          <Link className="bag-link" to="/cart" aria-label={bagLabel}>
            <ShoppingBag size={17} strokeWidth={1.6} aria-hidden="true" />
            <span>Bag</span>
            <span className={`bag-count${count > 0 ? " bag-count-active" : ""}`} aria-hidden="true">
              {count}
            </span>
          </Link>
          <button
            className="menu-toggle"
            type="button"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
        {menuOpen && (
          <nav className="mobile-nav" aria-label="Mobile navigation">
            <Link to="/" onClick={close}>
              Home
            </Link>
            <Link to="/shop" onClick={close}>
              Shop all
            </Link>
            <Link to="/" hash="popular-categories" onClick={close}>
              Categories
            </Link>
            <Link to="/" hash="new-arrivals" onClick={close}>
              New arrivals
            </Link>
            {visibleIsAdmin && (
              <Link to="/admin" onClick={close}>
                Manage products
              </Link>
            )}
            {visibleUser ? (
              <>
                <Link to="/account/orders" onClick={close}>
                  Order history
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    void signOut();
                  }}
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link to="/auth" onClick={close}>
                Account
              </Link>
            )}
          </nav>
        )}
      </header>
    </>
  );
}

export function StoreFooter() {
  return (
    <footer className="store-footer">
      <div className="footer-topline">
        <span>First Assignment / Online shop</span>
        <span>Considered tech for everyday life.</span>
      </div>
      <div className="footer-main">
        <p className="footer-wordmark">
          Good tech.
          <br />
          <em>Better every day.</em>
        </p>
        <div className="footer-links">
          <span className="eyebrow">A place to begin</span>
          <Link to="/shop">
            Shop all products <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
          <Link to="/admin">
            Manage products <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
          <Link to="/account/orders">
            Order history <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>
      <div className="footer-bottomline">
        <span>© 2026 First Assignment</span>
        <span>Category photography via Unsplash.</span>
        <a href="#main-content">Back to top ↑</a>
      </div>
    </footer>
  );
}

export function BackendNotice({ compact = false }: { compact?: boolean }) {
  return (
    <aside className={`backend-notice${compact ? " backend-notice-compact" : ""}`} role="status">
      <span className="status-dot" aria-hidden="true" />
      <div>
        <strong>Store setup in progress</strong>
        {!compact && (
          <p>Connect your Supabase project to load the live catalogue and switch on shopping.</p>
        )}
      </div>
    </aside>
  );
}
