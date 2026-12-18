// When something happened, in the teacher's own words for dates: the
// Scribbles panel says since when he was paused, and the Owner settings
// since when he decides
export const when = (at: string) => new Date(at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
