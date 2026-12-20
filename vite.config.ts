import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
    plugins: [{
        name: 'shared-seller-footer',
        transformIndexHtml: {
            order: 'pre',
            handler: (html) => html.replace('<!-- seller -->', () => readFileSync('src/ui/seller.html', 'utf8')),
        },
    }],
    server: {
        port: 5175,
        strictPort: true,
    },
    build: {
        rollupOptions: {
            input: {
                ...Object.fromEntries(['product', 'terms', 'privacy', 'refund'].map(page =>
                    [page, new URL(`./${page}.html`, import.meta.url).pathname])),
                main: new URL('./index.html', import.meta.url).pathname,
                mypage: new URL('./mypage.html', import.meta.url).pathname,
                admin: new URL("./admin.html", import.meta.url).pathname,
                adminBilling: new URL('./admin-billing.html', import.meta.url).pathname,
            }
        }
    }
});
