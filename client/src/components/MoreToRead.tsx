// On the Teacher page, above the cards: the server counts more sentences
// waiting, or more to check in on, than the page shows. The cards never
// change by themselves while a teacher reads them, so a button gets the
// latest. Right after that, if some are still missing, they can't be shown
// at all (a broken record), and another press wouldn't help.
function MoreToRead({
  waiting,
  checkIn,
  stuck,
  again,
  loading,
  disabled,
  onShow,
}: {
  // How many more than the page shows
  waiting: number;
  checkIn: number;
  stuck: boolean;
  // The latest was asked for and didn't come: the button to try again
  again: boolean;
  loading: boolean;
  disabled: boolean;
  onShow: () => void;
}) {
  const some = waiting > 0 || checkIn > 0;
  const button = again || (some && !stuck);
  return (
    <div className={some || button ? "paper-review__more" : "visually-hidden"}>
      {/* Always on the page, so a screen reader hears the words when they
          come. Only the words: the button has its own. */}
      <p aria-live="polite">
        {!some ? "" : stuck ? "Something here can't be shown. Tell the site's owner." : moreLine(waiting, checkIn)}
      </p>
      {button && (
        <button type="button" className="paper-btn paper-btn--action" disabled={disabled} onClick={onShow}>
          {loading ? "Getting the latest…" : "Show the latest"}
        </button>
      )}
    </div>
  );
}

const moreLine = (waiting: number, checkIn: number) => {
  if (waiting === 0) return `${checkIn} more to check in on.`;
  const line = waiting === 1 ? "1 more sentence is waiting" : `${waiting} more sentences are waiting`;
  return checkIn === 0 ? `${line}.` : `${line}, with ${checkIn} to check in on.`;
};

export default MoreToRead;
