import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/app/app";
import { Providers } from "@/app/providers";
import { setupNative } from "@/lib/native/native";
import { syncTheme } from "@/lib/theme/theme";
import "@/styles/index.css";

syncTheme();
setupNative();

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <Providers>
      <App />
    </Providers>
  </StrictMode>,
);
