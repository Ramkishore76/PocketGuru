import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Vite configuration for PocketGuru mobile-first React frontend.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/auth": "http://127.0.0.1:8000",
      "/students": "http://127.0.0.1:8000",
      "/lessons": "http://127.0.0.1:8000",
      "/quizzes": "http://127.0.0.1:8000",
      "/doubts": "http://127.0.0.1:8000",
      "/health": "http://127.0.0.1:8000",
    },
  },
});
