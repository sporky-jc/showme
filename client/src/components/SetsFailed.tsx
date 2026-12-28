import React from "react";

// The pages about sets (Sets.tsx, Quiz.tsx), when their data didn't come
function SetsFailed({ retry }: { retry: () => void }) {
  return (
    <div className="page-message" role="alert">
      <p>We couldn&apos;t load the sets. Check your internet connection, then try again.</p>
      <button type="button" className="paper-btn paper-btn--action" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

export default SetsFailed;
