// variables for item per page displayed on different pages

export const SentencesPerPageForMyPage = 8;

export const DisplayCollectionSentences = 12;

// Which screens get the smaller copies of the Welcome screen's photos
// (public/images/*-phone.jpg): phones held upright, at most 480 px wide and at
// least 16:9 tall. Each photo is a wide strip with its main part in the
// middle, because nearly every box it shows in is one. Used by pages/Welcome.tsx,
// pages/About.tsx and by index.html's early download of the first photo
// (vite.config.ts).
export const phonePhotoMedia = "(max-width: 480px) and (max-aspect-ratio: 9/16)";
