import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, '.', '');
  const isServe = command === 'serve';

  return {
    plugins: [react(), tailwindcss()],
    define: isServe
      ? {
          __DEV_GEMINI_API_KEY__: JSON.stringify(env.GEMINI_API_KEY || ''),
          __DEV_GEMINI_MODEL__: JSON.stringify(env.GEMINI_MODEL || ''),
          __DEV_OLLAMA_URL__: JSON.stringify(env.OLLAMA_URL || 'http://localhost:11434'),
          __DEV_OLLAMA_MODEL__: JSON.stringify(env.OLLAMA_MODEL || ''),
        }
      : {
          __DEV_GEMINI_API_KEY__: JSON.stringify(''),
          __DEV_GEMINI_MODEL__: JSON.stringify(env.GEMINI_MODEL || ''),
          __DEV_OLLAMA_URL__: JSON.stringify(env.OLLAMA_URL || 'http://localhost:11434'),
          __DEV_OLLAMA_MODEL__: JSON.stringify(env.OLLAMA_MODEL || ''),
        },
    build: {
      target: 'es2022',
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    },
  };
});
