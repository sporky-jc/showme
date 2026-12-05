import { useSelector } from "react-redux";
import { useFeature } from "./features";
import type { User } from "./api/types";
import type { RootState } from "./reducers/types";

// A grown-up who signed up for their kids (spec/SPEC-family-sign-up.md): not
// a teacher. They don't write: their home is My kids. Only while the
// classCodes feature is on.
export const isParent = (user: Partial<User> | null | undefined, classCodes: boolean) =>
  classCodes && user?.role === "grownUp" && user.isAdmin !== true;

export const useIsParent = (): boolean => {
  const classCodes = useFeature("classCodes");
  return useSelector((state: RootState) => isParent(state.user, classCodes));
};
