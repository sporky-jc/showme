// Whether the person has put the keyboard somewhere themselves. A button
// (or a choice) that was turned off or taken away leaves it nowhere (on the page's body,
// or still on the button that's off), and then the page may place it.
export const movedOn = () => {
  const at = document.activeElement;
  return at !== null && at !== document.body && !((at instanceof HTMLButtonElement || at instanceof HTMLInputElement) && at.disabled);
};
