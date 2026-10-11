import React from "react";
import "./Loader.css";

const Spinner = ({ fullScreen = false, size = "md", text }) => {
  return (
    <div className={`spinner-container ${fullScreen ? "is-fullscreen" : "is-inline"}`}>
      <div className={`spinner-ring spinner-${size}`} role="status" aria-label="Loading">
        <span className="sr-only">Loading...</span>
      </div>
      {text && <span className="spinner-text">{text}</span>}
    </div>
  );
};

export default Spinner;
