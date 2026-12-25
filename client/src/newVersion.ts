// Loads the page a student is opening. Pages are downloaded on demand (see
// NavbarComp), so after a new deploy a tab that was opened earlier may ask
// for an old page file that no longer exists. Reload to pick up the new
// version, but at most once every 10 seconds, so a file that is missing for
// some other reason (e.g. the network is down) can't cause a reload loop;
// then the page shows its "couldn't load" message.
// Only for a page being opened: a reload throws away what is being typed, so
// a download in the background (the other pages, Scribbles in 3D) must never
// cause one.
export async function openPage<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (!mayReload()) throw error;
    window.location.reload();
    return new Promise<T>(() => {}); // the page is going: nothing more to show
  }
}

const mayReload = () => {
  // Offline, a reload can't help (and would replace the app with the
  // browser's offline page)
  if (!navigator.onLine) return false;
  try {
    const last = Number(sessionStorage.getItem("reloadedForNewVersionAt"));
    if (Date.now() - last < 10000) return false;
    sessionStorage.setItem("reloadedForNewVersionAt", String(Date.now()));
    return true;
  } catch {
    return false; // storage blocked: show the message rather than risk a loop
  }
};
