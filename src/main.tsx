import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/arimo/latin-400.css";
import "@fontsource/arimo/latin-400-italic.css";
import "@fontsource/arimo/latin-700.css";
import "@fontsource/arimo/latin-700-italic.css";
import App from "./App";
import "./index.css";
import { initEmptyFieldHighlighter } from "./utils/emptyFieldHighlight";

initEmptyFieldHighlighter();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
