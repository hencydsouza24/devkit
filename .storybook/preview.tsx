import addonA11y from "@storybook/addon-a11y";
import { definePreview } from "@storybook/react-vite";
import "../src/styles/index.css";

// Checks like toBeVisible and contrast read the first frame of an entrance fade (opacity 0).
if (import.meta.env.VITEST || navigator.webdriver) {
  const style = document.createElement("style");
  style.textContent = "*, ::view-transition-group(*) { animation-duration: 0s !important; transition-duration: 0s !important; }";
  document.head.append(style);
}

export default definePreview({
  addons: [addonA11y()],
  parameters: {
    a11y: { test: "error" },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
});
