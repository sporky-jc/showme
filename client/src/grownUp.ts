import { useSelector } from "react-redux";
import { useFeature } from "./features";
import type { User } from "./api/types";
import type { RootState } from "./reducers/types";

// A grown-up who signed up for their kids (spec/SPEC-family-sign-up.md): not
// a teacher. They don't write: their home is My kids. Only while the
// classCodes feature is on.
export const isParent = (user: Partial<User> | null | undefined, classCodes: boolean) =>
  classCodes && user?.role === "grownUp" && user.isAdmin !== true;

// A grown-up who isn't a teacher, while it isn't known whether this site has
// families (the features are on their way, or didn't come). Likely a parent:
// never a student's page.
export const useMaybeParent = (): boolean =>
  useSelector(({ user, session }: RootState) => user.role === "grownUp" && user.isAdmin !== true && !session.featuresKnown);

export const useIsParent = (): boolean => {
  const classCodes = useFeature("classCodes");
  return useSelector((state: RootState) => isParent(state.user, classCodes));
};
