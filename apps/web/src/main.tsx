import React from "react";
import ReactDOM from "react-dom/client";
import "./style.css";

function App() {
  return (
    <main>
      <header>
        <p className="eyebrow">Municipal Procurement</p>
        <h1>Public Bid Board</h1>
      </header>
      <section aria-labelledby="welcome-heading">
        <h2 id="welcome-heading">A clear view of public opportunities</h2>
        <p>
          The application foundation is ready. Solicitation discovery and
          procurement workflows will be added in the next phases.
        </p>
        <a href="/health">Check API status</a>
      </section>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
