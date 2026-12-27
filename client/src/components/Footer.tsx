import React from "react";
import { Link, NavLink } from "react-router";
import PaperHills from "./PaperHills";
import PrivacyLink from "./PrivacyLink";

// React footer component: the paper hills along the bottom of every page on a wide screen
// (phones have the main links there instead: see NavbarComp),
// with the copyright on a small white label (src/theme/paper.css).
// `inert` while someone logs out, like the parts under the top bar's cover.
export default function Footer({ inert }: { inert?: boolean }) {
  return (
    <footer className="site-footer paper-footer" inert={inert}>
      <PaperHills className="paper-footer__hills" />
      <div className="paper-footer__text">
        &copy; {new Date().getFullYear()} Copyright:{" "}
        <Link to="/" className="paper-footer__home">
          Show ME
        </Link>
        <NavLink to="/terms" className="paper-privacy-link">
          Terms
        </NavLink>
        <PrivacyLink />
      </div>
    </footer>
  );
}
