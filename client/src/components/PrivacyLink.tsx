import React from "react";
import { useSelector } from "react-redux";
import { NavLink } from "react-router";
import type { RootState } from "../reducers/types";

// The link to the Privacy page. The page is for grown-ups, so a kid signed in
// with a badge doesn't get the link.
export default function PrivacyLink() {
  const user = useSelector((state: RootState) => state.user);
  if (user.role === "kid") return null;
  return (
    <NavLink to="/privacy" className="paper-privacy-link">
      Privacy
    </NavLink>
  );
}
