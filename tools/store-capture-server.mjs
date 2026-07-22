import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(projectRoot, 'src');
const port = 4173;

const [messages, optionsHtml, optionsCss, optionsScript, contentCss, contentScript] = await Promise.all([
    readFile(path.join(sourceRoot, '_locales/en/messages.json'), 'utf8').then(JSON.parse),
    readFile(path.join(sourceRoot, 'options.html'), 'utf8'),
    readFile(path.join(sourceRoot, 'styles.css'), 'utf8'),
    readFile(path.join(sourceRoot, 'options.js'), 'utf8'),
    readFile(path.join(sourceRoot, 'content.css'), 'utf8'),
    readFile(path.join(sourceRoot, 'content.js'), 'utf8'),
]);

const demoSettings = {
    enabled: true,
    categories: [
        { id: 'coding', name: 'Coding' },
        { id: 'friends', name: 'Friends' },
        { id: 'music', name: 'Music' },
    ],
    assignments: {
        friend_stream: 'friends',
        piratesoftware: 'coding',
        synthwave: 'music',
        theprimeagen: 'coding',
    },
};

function escapeInlineScript(script) {
    return script.replaceAll('</script>', '<\\/script>');
}

function chromeShim() {
    return `
        window.__simpleTwitchStore = ${JSON.stringify(demoSettings)};
        const __simpleTwitchMessages = ${JSON.stringify(messages)};
        function __simpleTwitchGetMessage(key, substitutions) {
            let value = __simpleTwitchMessages[key]?.message || '';
            const values = Array.isArray(substitutions) ? substitutions : [substitutions];
            values.forEach((entry, index) => {
                value = value.replaceAll('$' + (index + 1), entry ?? '');
            });
            return value;
        }
        window.chrome = {
            i18n: { getMessage: __simpleTwitchGetMessage },
            runtime: {
                getManifest: () => ({ version: '0.3.2' }),
                lastError: null,
                sendMessage: () => {},
            },
            storage: {
                local: {
                    get: (_keys, callback) => callback({ ...window.__simpleTwitchStore }),
                    set: (values, callback) => {
                        Object.assign(window.__simpleTwitchStore, values);
                        callback?.();
                    },
                },
                onChanged: { addListener: () => {} },
            },
        };
        window.confirm = () => true;
    `;
}

function renderOptions() {
    return optionsHtml
        .replace('<link rel="stylesheet" href="styles.css" />', `<style>${optionsCss}</style>`)
        .replace(
            '<script src="options.js"></script>',
            () =>
                `<script>${escapeInlineScript(chromeShim())}</script><script>${escapeInlineScript(optionsScript)}</script>`
        );
}

const channels = [
    { login: 'theprimeagen', name: 'ThePrimeagen', category: 'Software and Game Development', color: '#ccff65' },
    { login: 'piratesoftware', name: 'PirateSoftware', category: 'Software and Game Development', color: '#ff8a65' },
    { login: 'synthwave', name: 'Synthwave Radio', category: 'Music', color: '#65d8ff' },
    { login: 'friend_stream', name: 'A Friendly Stream', category: 'Just Chatting', color: '#ff65c8' },
    { login: 'chess', name: 'Chess', category: 'Chess', color: '#d3a565' },
    { login: 'speedrun', name: 'Speedrun Central', category: 'Retro', color: '#8f7cff' },
];

function sidebarCard(channel) {
    return `
        <div class="side-nav-card">
            <a data-test-selector="followed-channel" href="https://www.twitch.tv/${channel.login}">
                <span class="avatar" style="--avatar-color: ${channel.color}">${channel.name.slice(0, 1)}</span>
                <span class="side-copy"><strong>${channel.name}</strong><small>${channel.category}</small></span>
                <span class="live-dot"></span>
            </a>
        </div>
    `;
}

function channelCard(channel, index) {
    return `
        <article class="channel-follow-listing--card">
            <div class="channel-preview preview-${index}" data-a-target="user-card-modal">
                <a href="https://www.twitch.tv/${channel.login}" aria-label="Open ${channel.name}">
                    <span class="live-badge">LIVE</span>
                    <span class="viewer-count">${[12.4, 8.1, 3.2, 1.8, 7.6, 2.3][index]}K viewers</span>
                    <span class="preview-mark">${channel.name.slice(0, 1)}</span>
                </a>
            </div>
            <div class="channel-meta">
                <span class="avatar" style="--avatar-color: ${channel.color}">${channel.name.slice(0, 1)}</span>
                <span><strong>${channel.name}</strong><small>${channel.category}</small></span>
            </div>
        </article>
    `;
}

function renderTwitch() {
    const initialFilterScript = `
        const requestedFilter = new URLSearchParams(window.location.search).get('filter');
        if (requestedFilter) {
            window.requestAnimationFrame(() => {
                window.requestAnimationFrame(() => {
                    const filter = document.querySelector('.simpletwitch-filter-select');
                    if (filter && [...filter.options].some((option) => option.value === requestedFilter)) {
                        filter.value = requestedFilter;
                        filter.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                });
            });
        }
    `;

    return `<!doctype html>
        <html lang="en">
            <head>
                <meta charset="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <title>Following Channels - Twitch</title>
                <style>
                    :root {
                        --color-background-base: #18181b;
                        --color-background-input: #0e0e10;
                        --color-border-base: #303032;
                        --color-text-base: #efeff1;
                        --color-text-alt: #adadb8;
                        color-scheme: dark;
                        font-family: Inter, ui-sans-serif, system-ui, sans-serif;
                    }
                    * { box-sizing: border-box; }
                    body { margin: 0; overflow: hidden; background: #0e0e10; color: #efeff1; }
                    a { color: inherit; text-decoration: none; }
                    .topbar { height: 50px; display: flex; align-items: center; gap: 22px; padding: 0 18px; border-bottom: 1px solid #26262c; background: #18181b; }
                    .twitch-mark { color: #a970ff; font-size: 24px; font-weight: 900; }
                    .topbar strong { font-size: 15px; }
                    .search { width: 350px; margin: 0 auto; padding: 9px 14px; border-radius: 7px; background: #2f2f35; color: #adadb8; }
                    .layout { display: grid; grid-template-columns: 238px 1fr; height: calc(100vh - 50px); }
                    .side-nav-section { overflow: hidden; padding: 14px 10px; background: #1f1f23; }
                    .followed-side-nav-header { display: flex; justify-content: space-between; padding: 4px 8px 10px; font-size: 13px; text-transform: uppercase; }
                    .side-nav-card a { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 5px 7px; border-radius: 6px; }
                    .side-nav-card a:hover { background: #2a2a2e; }
                    .side-copy { display: grid; min-width: 0; flex: 1; }
                    .side-copy strong, .side-copy small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                    .side-copy strong { font-size: 13px; }
                    .side-copy small { color: #adadb8; font-size: 11px; }
                    .live-dot { width: 8px; height: 8px; border-radius: 50%; background: #eb0400; }
                    .avatar { display: grid; width: 34px; height: 34px; flex: 0 0 auto; place-items: center; border-radius: 50%; background: var(--avatar-color); color: #18181b; font-weight: 900; }
                    main { overflow-y: auto; padding: 26px 34px; background: #0e0e10; }
                    [data-a-target="following-channels-header"] h1 { margin: 0; font-size: 26px; }
                    [data-a-target="following-channels-header"] p { margin: 5px 0 0; color: #adadb8; }
                    .channel-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px 16px; }
                    .channel-follow-listing--card { min-width: 0; }
                    .channel-preview { position: relative; aspect-ratio: 16 / 9; overflow: hidden; background: linear-gradient(135deg, #5227a8, #15151a 70%); }
                    .channel-preview::after { content: ''; position: absolute; inset: 0; background: radial-gradient(circle at 70% 25%, rgba(255,255,255,.18), transparent 28%); pointer-events: none; }
                    .preview-1 { background: linear-gradient(135deg, #93372e, #211315 72%); }
                    .preview-2 { background: linear-gradient(135deg, #176875, #111a29 72%); }
                    .preview-3 { background: linear-gradient(135deg, #7b245f, #1b1320 72%); }
                    .preview-4 { background: linear-gradient(135deg, #66512f, #181714 72%); }
                    .preview-5 { background: linear-gradient(135deg, #3c2b92, #16131f 72%); }
                    .channel-preview > a { position: absolute; inset: 0; }
                    .preview-mark { position: absolute; inset: 0; display: grid; place-items: center; color: rgba(255,255,255,.8); font-size: 76px; font-weight: 900; }
                    .live-badge, .viewer-count { position: absolute; z-index: 1; border-radius: 4px; padding: 3px 6px; color: #fff; font-size: 11px; font-weight: 800; }
                    .live-badge { top: 10px; left: 10px; background: #eb0400; }
                    .viewer-count { bottom: 9px; left: 9px; background: rgba(0,0,0,.72); }
                    .channel-meta { display: flex; align-items: center; gap: 10px; padding-top: 9px; }
                    .channel-meta > span:last-child { display: grid; min-width: 0; }
                    .channel-meta strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; }
                    .channel-meta small { color: #adadb8; font-size: 12px; }
                    ${contentCss}
                </style>
            </head>
            <body>
                <header class="topbar"><span class="twitch-mark">glitch</span><strong>Browse</strong><div class="search">Search</div><strong>Viewer</strong></header>
                <div class="layout">
                    <aside class="side-nav-section">
                        <div class="followed-side-nav-header"><strong>For You</strong><span data-a-target="side-nav-header-expanded">◀</span></div>
                        ${channels.map(sidebarCard).join('')}
                    </aside>
                    <main>
                        <header data-a-target="following-channels-header"><h1>Following Channels</h1><p>Live channels you follow</p></header>
                        <div class="channel-grid">${channels.map(channelCard).join('')}</div>
                    </main>
                </div>
                <script>${escapeInlineScript(chromeShim())}</script>
                <script>${escapeInlineScript(contentScript)}</script>
                <script>${escapeInlineScript(initialFilterScript)}</script>
            </body>
        </html>`;
}

function renderPromo() {
    return `<!doctype html>
        <html lang="en"><head><meta charset="utf-8" /><style>
            * { box-sizing: border-box; }
            html, body { width: 100%; height: 100%; margin: 0; }
            body { display: grid; place-items: center; overflow: hidden; background: radial-gradient(circle at 80% 15%, #a970ff 0, #5c22bd 28%, #18181b 72%); color: white; font-family: Inter, ui-sans-serif, system-ui, sans-serif; }
            .mark { display: grid; width: 92px; height: 92px; place-items: center; border-radius: 25px; background: #9147ff; box-shadow: 0 18px 45px rgba(0,0,0,.32); font-size: 43px; }
            .brand { display: flex; align-items: center; gap: 24px; }
            strong { display: block; font-size: 31px; letter-spacing: -.04em; }
            span { display: block; margin-top: 5px; color: #ded0f7; font-size: 15px; }
        </style></head><body><div class="brand"><div class="mark">◆</div><div><strong>SimpleTwitch</strong><span>Your channels. Your categories.</span></div></div></body></html>`;
}

createServer((request, response) => {
    const requestUrl = new URL(request.url || '/', `http://127.0.0.1:${port}`);
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (requestUrl.pathname === '/options') {
        response.end(renderOptions());
        return;
    }
    if (requestUrl.pathname === '/promo') {
        response.end(renderPromo());
        return;
    }
    if (requestUrl.pathname === '/directory/following/channels') {
        response.end(renderTwitch());
        return;
    }
    response.statusCode = 404;
    response.end('Not found');
}).listen(port, '127.0.0.1', () => {
    console.log(`SimpleTwitch store capture server: http://127.0.0.1:${port}`);
});
