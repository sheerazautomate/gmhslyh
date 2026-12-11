import {defineConfig} from 'vite';
export default defineConfig({base:process.env.BASE_PATH||'/',server:{allowedHosts:true},build:{target:'es2020'}});
