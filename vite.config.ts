import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";

export default defineConfig({
  plugins: [react()],
  base: "/MADRID_SER/",
  server: {
    port: 5173,
  },
  assetsInclude: ["**/*.csv"],
  build: {
    sourcemap: true,
  },
});
