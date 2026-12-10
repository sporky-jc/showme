import React from "react";
import { useSelector } from "react-redux";
import { NavLink } from "react-router";
import { useFeature } from "../features";
import type { RootState } from "../reducers/types";

// The link to the Privacy page. The page is for grown-ups and exists only
// while family sign-up is on, so a signed-in kid doesn't get the link, and
// nobody does while sign-up is off.
export default function PrivacyLink() {
  const classCodes = useFeature("classCodes");
  const user = useSelector((state: RootState) => state.user);
  if (!classCodes || user.role === "kid") return null;
  return (
    <NavLink to="/privacy" className="paper-privacy-link">
      Privacy
    </NavLink>
  );
}
