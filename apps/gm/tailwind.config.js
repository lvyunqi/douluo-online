import {heroui} from "@heroui/theme";

export default {
  content: ["./index.html", "./src/**/*.{js,jsx}", "./node_modules/@heroui/theme/dist/**/*.{js,mjs}"],
  darkMode: "class",
  plugins: [heroui({
    themes: {
      light: {
        colors: {
          primary: {DEFAULT: "#065e53", foreground: "#ffffff"},
          focus: "#087a69",
        },
      },
    },
  })],
};
