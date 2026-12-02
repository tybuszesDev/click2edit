import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "click2edit/styles.css";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root not found");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
