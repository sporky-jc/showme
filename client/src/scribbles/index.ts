// Scribbles the pencil. Pages import him from here and nowhere else in this
// folder (an ESLint rule holds that), so his look and moves can change here
// without touching the pages.
export { default } from "./Scribbles";
export type { ScribblesMood, ScribblesProp, ScribblesReaction } from "./Scribbles";
export { ABOUT_LINES, FRAME_LINES, GALLERY_LINES, SHOW_TIPS, WELCOME_LINES } from "./tips";
export { mayTellOfHarm } from "./moves";
export { useScribblesCoach } from "./useScribblesCoach";
export type { ScribblesMoves } from "./useScribblesCoach";
