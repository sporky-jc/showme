// When a read is over, however it ended (whoever asked for it hears that it
// failed), or once it has taken too long
const settledOrLate = (read: Promise<unknown>, patience: number) =>
  new Promise<void>((resolve) => {
    const late = setTimeout(resolve, patience);
    const over = () => {
      clearTimeout(late);
      resolve();
    };
    read.then(over, over);
  });

// Makes calls that arrive close together share one `read`, so a crowd can't
// make the server hold the same big list many times over.
//
// Every caller gets a read that started after they asked: one that arrives
// while a read is out shares the next, never the one under way. So a sentence
// that has just left the gallery is never handed out by a read from before.
//
// A read that is stuck holds the next one up for `patience` at most.
export const shareReads = <T>(read: () => Promise<T>, patience = 5000) => {
  let current: Promise<unknown> = Promise.resolve();
  let next: Promise<T> | undefined;
  return () => {
    next ??= settledOrLate(current, patience)
      .then(() => {
        next = undefined;
        const mine = read();
        current = mine;
        return mine;
      });
    return next;
  };
};
