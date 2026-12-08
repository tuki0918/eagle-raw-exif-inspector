import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/index.css";
import "@/App.css";
import "@/batch/batch.css";
import BatchApp from "@/batch/BatchApp";

// biome-ignore lint/style/noNonNullAssertion:
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BatchApp />
  </StrictMode>,
);
