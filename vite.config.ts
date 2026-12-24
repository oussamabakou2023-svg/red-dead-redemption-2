import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  base: '/red-dead-redemption-2/', // <--- تأكد أن هذا السطر مكتوب بهذا الشكل
  plugins: [react(), tailwindcss(), viteSingleFile()],
})
