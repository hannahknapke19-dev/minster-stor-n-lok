import { useState } from "react";
import { Lock, Menu, Phone, X } from "lucide-react";
import { BUSINESS, PAGES } from "../business";

const YEAR = new Date().getFullYear();

export function Brand() {
  return (
    <a href="#units" className="brand" aria-label={`${BUSINESS.name} home`}>
      <span className="brand-mark"><Lock strokeWidth={2.4} /></span>
      <span className="brand-text">
        <span className="brand-name">Minster <span>Stor-N-Lok</span></span>
        <span className="brand-sub">Self Storage · Minster, Ohio</span>
      </span>
    </a>
  );
}

export function Header({ page }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="site-header">
      <div className="container header-inner">
        <Brand />
        <nav className={`nav ${open ? "open" : ""}`} aria-label="Main">
          {Object.entries(PAGES).map(([key, label]) => (
            <a key={key} href={`#${key}`} className={page === key ? "active" : ""} onClick={() => setOpen(false)}>
              {label}
            </a>
          ))}
        </nav>
        <div className="header-cta">
          <a className="header-phone" href={BUSINESS.phoneHref}><Phone />{BUSINESS.phone}</a>
          <button className="menu-btn" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Brand />
            <p className="footer-about">Clean, secure, locally owned self storage with simple month-to-month rentals.</p>
          </div>
          <div>
            <h4>Visit</h4>
            <p>{BUSINESS.street}<br />{BUSINESS.cityStateZip}</p>
          </div>
          <div>
            <h4>Contact</h4>
            <p>
              <a href={BUSINESS.phoneHref}>{BUSINESS.phone}</a><br />
              Mail: {BUSINESS.mailing}
            </p>
          </div>
          <div>
            <h4>Office hours</h4>
            <p>{BUSINESS.hours}</p>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {YEAR} {BUSINESS.name}. All rights reserved.</span>
          <span>
            <a href="#units">Rent a Unit</a> · <a href="#account">Pay my bill</a> · <a href="#admin">Owner login</a>
          </span>
        </div>
      </div>
    </footer>
  );
}

export function PageHero({ eyebrow, title, subtitle, children }) {
  return (
    <div className="page-hero">
      <div className="container page-hero-row">
        <div>
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}
