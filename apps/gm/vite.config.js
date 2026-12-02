import tailwindcss from "@tailwindcss/vite";
import {defineConfig} from "vite";

const proxy = {
  "/api/gm": {target: process.env.GM_API_TARGET || "http://127.0.0.1:7790"},
};

export default defineConfig({plugins: [tailwindcss()], esbuild: {jsx: "automatic"}, server: {proxy}, preview: {proxy}});
