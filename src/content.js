/**
 * Route, storage, DOM, and filter constants.
 */

const FOLLOWING_CHANNELS_PATH = '/directory/following/channels';

const SIDEBAR_VISIBILITY_CLASSES = {
    hideSidebarLiveChannels: 'simpletwitch-hide-sidebar-live',
    hideSidebarRecommendedCategories: 'simpletwitch-hide-sidebar-categories',
    hideSidebarViewerRecommendations: 'simpletwitch-hide-sidebar-viewer-recommendations',
};
const SETTINGS_STORAGE_KEYS = ['categories', 'assignments', ...Object.keys(SIDEBAR_VISIBILITY_CLASSES)];
const ALL_CHANNELS_FILTER_ID = '__all__';
const UNASSIGNED_CHANNELS_FILTER_ID = '__unassigned__';

const CHANNEL_CARD_SELECTOR = '.channel-follow-listing--card';
const USER_CARD_MODAL_SELECTOR = '[data-a-target="user-card-modal"]';
const FOLLOWING_CHANNELS_HEADER_SELECTOR = '[data-a-target="following-channels-header"]';
const PAGE_TOOLBAR_ID = 'simpletwitch-toolbar';
const SIDEBAR_FILTER_ID = 'simpletwitch-sidebar-filter';
const SIDEBAR_CHANNEL_LINK_SELECTOR = 'a[data-test-selector="followed-channel"]';
const CATEGORY_SLOT_CLASS = 'simpletwitch-category-slot';
const HIDDEN_CHANNEL_CARD_CLASS = 'simpletwitch-card-hidden';
const HIDDEN_SIDEBAR_CHANNEL_CLASS = 'simpletwitch-sidebar-hidden';
const CHANNEL_LOAD_RETRY_MS = 1500;
const CHANNEL_LOAD_IDLE_MS = 6000;
const PAGINATION_PROBE_MS = 120;
const PAGINATION_TRIGGER_SELECTOR = '.scrollable-trigger__wrapper';
const PRELOADING_CLASS = 'simpletwitch-preloading';
const PINNED_CONTENT_CLASS = 'simpletwitch-pagination-pinned';
const SCROLL_OFFSET_PROPERTY = '--simpletwitch-pagination-offset';

/**
 * Render state shared between the page toolbar and sidebar controls.
 */

let currentSettings = { categories: [], assignments: {} };
let activeFilterId = ALL_CHANNELS_FILTER_ID;
let isRenderScheduled = false;
let channelLoading;

/**
 * General localization, route, and category helpers.
 */

// Resolves an English extension message and falls back to its key when it is missing.
function getMessage(key, substitutions) {
    return chrome.i18n.getMessage(key, substitutions) || key;
}

// Detects the exact Following Channels route independently from Twitch's interface language.
function isFollowingPage() {
    return window.location.pathname.replace(/\/$/, '') === FOLLOWING_CHANNELS_PATH;
}

// Returns a display-only sorted copy so storage order is never mutated by rendering.
function getSortedCategories() {
    return [...currentSettings.categories].sort((firstCategory, secondCategory) =>
        firstCategory.name.localeCompare(secondCategory.name, undefined, { sensitivity: 'base' })
    );
}

// Builds the valid category-id set used to ignore assignments left behind by deleted categories.
function getValidCategoryIds() {
    return new Set(currentSettings.categories.map(({ id }) => id));
}

// Extracts a language-independent Twitch login from a followed-channel card link.
function getChannelLoginFromCard(channelCard) {
    const candidateLinks = channelCard.querySelectorAll(`${USER_CARD_MODAL_SELECTOR} a[href]`);

    for (const candidateLink of candidateLinks) {
        try {
            const channelUrl = new URL(candidateLink.href, window.location.origin);
            const pathSegments = channelUrl.pathname.split('/').filter(Boolean);

            if (channelUrl.hostname === 'www.twitch.tv' && pathSegments.length === 1) {
                return decodeURIComponent(pathSegments[0]).toLocaleLowerCase('en-US');
            }
        } catch {
            // Ignore malformed links injected by Twitch experiments.
        }
    }

    return '';
}

// Returns the cards currently loaded by Twitch; later lazy-loaded cards are discovered on the next render.
function getLoadedChannelCards() {
    return [...document.querySelectorAll(CHANNEL_CARD_SELECTOR)];
}

// Returns a channel's assigned category only while that category still exists.
function getAssignedCategoryId(channelLogin) {
    const assignedCategoryId = currentSettings.assignments[channelLogin];
    return getValidCategoryIds().has(assignedCategoryId) ? assignedCategoryId : '';
}

/**
 * Page-card category controls.
 */

// Creates one select option using textContent to keep category names inert.
function createOption(value, label) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    return option;
}

// Saves or removes a channel assignment and immediately synchronizes both Twitch filters.
function setChannelAssignment(channelLogin, categoryId) {
    const nextAssignments = { ...currentSettings.assignments };

    if (categoryId) {
        nextAssignments[channelLogin] = categoryId;
    } else {
        delete nextAssignments[channelLogin];
    }

    currentSettings = { ...currentSettings, assignments: nextAssignments };
    chrome.storage.local.set({ assignments: nextAssignments }, () => {
        if (chrome.runtime.lastError) {
            showStatus(chrome.runtime.lastError.message, true);
            loadSettings(scheduleRender);
            return;
        }

        showStatus(getMessage('assignmentSaved'));
        render();
    });
}

// Builds the category selector injected at the top of one followed-channel card.
function createCategorySelect(channelLogin) {
    const categorySelect = document.createElement('select');
    categorySelect.className = 'simpletwitch-category-select';
    categorySelect.dataset.channelLogin = channelLogin;
    categorySelect.setAttribute('aria-label', getMessage('categoryForChannel', channelLogin));
    categorySelect.append(createOption('', getMessage('unassigned')));

    for (const category of getSortedCategories()) {
        categorySelect.append(createOption(category.id, category.name));
    }

    categorySelect.value = getAssignedCategoryId(channelLogin);
    categorySelect.addEventListener('change', () => setChannelAssignment(channelLogin, categorySelect.value));
    return categorySelect;
}

// Hydrates every currently loaded card and removes selectors entirely when no category exists.
function renderCards() {
    if (currentSettings.categories.length === 0) {
        document.querySelectorAll(`.${CATEGORY_SLOT_CLASS}`).forEach((categorySlot) => categorySlot.remove());
        return;
    }

    const expectedCategoryIds = ['', ...getSortedCategories().map(({ id }) => id)];

    for (const channelCard of getLoadedChannelCards()) {
        const userCardModal = channelCard.querySelector(USER_CARD_MODAL_SELECTOR);
        const channelLogin = getChannelLoginFromCard(channelCard);

        if (!userCardModal || !channelLogin) {
            continue;
        }

        let categorySlot = channelCard.querySelector(`.${CATEGORY_SLOT_CLASS}`);

        if (!categorySlot) {
            categorySlot = document.createElement('div');
            categorySlot.className = CATEGORY_SLOT_CLASS;
            categorySlot.addEventListener('click', (event) => event.stopPropagation());
            userCardModal.append(categorySlot);
        }

        const existingSelect = categorySlot.querySelector('.simpletwitch-category-select');
        const renderedCategoryIds = existingSelect ? [...existingSelect.options].map(({ value }) => value) : [];
        const isSelectCurrent =
            existingSelect?.dataset.channelLogin === channelLogin &&
            renderedCategoryIds.length === expectedCategoryIds.length &&
            renderedCategoryIds.every((categoryId, index) => categoryId === expectedCategoryIds[index]);

        if (isSelectCurrent) {
            existingSelect.value = getAssignedCategoryId(channelLogin);
        } else {
            categorySlot.replaceChildren(createCategorySelect(channelLogin));
        }
    }
}

/**
 * Sidebar filtering controls.
 */

// Returns the shared option model used by the page toolbar and left-sidebar filters.
function getFilterOptions() {
    return [
        { id: ALL_CHANNELS_FILTER_ID, name: getMessage('allCategories') },
        ...getSortedCategories(),
        { id: UNASSIGNED_CHANNELS_FILTER_ID, name: getMessage('unassigned') },
    ];
}

// Locates Twitch's followed-channel sidebar section without relying on visible translated labels.
function getSidebarSection() {
    return document.querySelector(SIDEBAR_CHANNEL_LINK_SELECTOR)?.closest('.side-nav-section') || null;
}

// Returns the followed-channel links currently rendered in Twitch's virtualized sidebar.
function getSidebarChannelLinks() {
    const sidebarSection = getSidebarSection();
    return sidebarSection ? [...sidebarSection.querySelectorAll(SIDEBAR_CHANNEL_LINK_SELECTOR)] : [];
}

// Extracts a normalized channel login from a Twitch sidebar link.
function getChannelLoginFromLink(channelLink) {
    try {
        const channelUrl = new URL(channelLink.href, window.location.origin);
        const pathSegments = channelUrl.pathname.split('/').filter(Boolean);
        return pathSegments.length === 1 ? decodeURIComponent(pathSegments[0]).toLocaleLowerCase('en-US') : '';
    } catch {
        return '';
    }
}

// Creates the compact filter control inserted below Twitch's followed-channel sidebar header.
function createSidebarFilter() {
    const sidebarFilter = document.createElement('div');
    sidebarFilter.id = SIDEBAR_FILTER_ID;
    sidebarFilter.className = 'simpletwitch-sidebar-filter';

    const filterSelect = document.createElement('select');
    filterSelect.className = 'simpletwitch-sidebar-select';
    filterSelect.setAttribute('aria-label', getMessage('sidebarFilterLabel'));
    filterSelect.addEventListener('change', () => {
        activeFilterId = filterSelect.value;
        renderToolbar();
        applyFilter();
    });

    sidebarFilter.append(filterSelect);
    return sidebarFilter;
}

// Mounts or updates the sidebar filter while preserving the active selection across Twitch routes.
function renderSidebarFilter() {
    const sidebarSection = getSidebarSection();
    if (!sidebarSection) {
        document.getElementById(SIDEBAR_FILTER_ID)?.remove();
        return;
    }

    let sidebarFilter = document.getElementById(SIDEBAR_FILTER_ID);
    if (!sidebarFilter) {
        sidebarFilter = createSidebarFilter();
        const sidebarHeader =
            sidebarSection.querySelector('.followed-side-nav-header') || sidebarSection.firstElementChild;
        sidebarHeader?.insertAdjacentElement('afterend', sidebarFilter);
    }

    sidebarFilter.hidden = !sidebarSection.querySelector('[data-a-target="side-nav-header-expanded"]');

    const filterOptions = getFilterOptions();
    if (!filterOptions.some(({ id }) => id === activeFilterId)) {
        activeFilterId = ALL_CHANNELS_FILTER_ID;
    }

    const filterSelect = sidebarFilter.querySelector('.simpletwitch-sidebar-select');
    const optionSignature = filterOptions.map(({ id, name }) => `${id}:${name}`).join('|');
    if (filterSelect.dataset.signature !== optionSignature) {
        filterSelect.replaceChildren(...filterOptions.map(({ id, name }) => createOption(id, name)));
        filterSelect.dataset.signature = optionSignature;
    }
    filterSelect.value = activeFilterId;
    filterSelect.disabled = currentSettings.categories.length === 0;
}

/**
 * Following Channels page toolbar.
 */

// Finds a stable insertion point for the page toolbar across Twitch layout experiments.
function findToolbarAnchor() {
    const followingChannelsHeader = document.querySelector(FOLLOWING_CHANNELS_HEADER_SELECTOR);
    if (followingChannelsHeader) {
        return followingChannelsHeader;
    }

    const firstChannelCard = document.querySelector(CHANNEL_CARD_SELECTOR);
    const mainHeading = firstChannelCard?.closest('main')?.querySelector('h1, h2');
    return mainHeading || null;
}

// Builds the Following Channels toolbar containing the shared filter, count, status, and options shortcut.
function createToolbar() {
    const toolbar = document.createElement('section');
    toolbar.id = PAGE_TOOLBAR_ID;
    toolbar.className = 'simpletwitch-toolbar';
    toolbar.setAttribute('aria-label', getMessage('extensionName'));

    const brand = document.createElement('div');
    brand.className = 'simpletwitch-brand';
    brand.innerHTML = '<span aria-hidden="true">◆</span><strong>SimpleTwitch</strong>';

    const controls = document.createElement('div');
    controls.className = 'simpletwitch-toolbar-controls';

    const filterLabel = document.createElement('label');
    filterLabel.className = 'simpletwitch-filter-label';
    filterLabel.textContent = getMessage('filterLabel');

    const filterSelect = document.createElement('select');
    filterSelect.className = 'simpletwitch-filter-select';
    filterSelect.setAttribute('aria-label', getMessage('filterLabel'));
    filterSelect.addEventListener('change', () => {
        activeFilterId = filterSelect.value;
        renderSidebarFilter();
        applyFilter();
    });
    filterLabel.append(filterSelect);

    const summary = document.createElement('span');
    summary.className = 'simpletwitch-summary';
    summary.setAttribute('aria-live', 'polite');

    const status = document.createElement('span');
    status.className = 'simpletwitch-status';
    status.setAttribute('role', 'status');

    const manage = document.createElement('button');
    manage.type = 'button';
    manage.className = 'simpletwitch-manage';
    manage.textContent = getMessage('manageCategories');
    manage.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'open-options' }));

    controls.append(filterLabel, summary, status, manage);
    toolbar.append(brand, controls);
    return toolbar;
}

// Mounts the page toolbar and refreshes its options only when the category signature changes.
function renderToolbar() {
    const toolbarAnchor = findToolbarAnchor();
    if (!toolbarAnchor) {
        return;
    }

    let toolbar = document.getElementById(PAGE_TOOLBAR_ID);
    if (!toolbar) {
        toolbar = createToolbar();
        toolbarAnchor.insertAdjacentElement('afterend', toolbar);
    }

    const filterOptions = getFilterOptions();
    if (!filterOptions.some(({ id }) => id === activeFilterId)) {
        activeFilterId = ALL_CHANNELS_FILTER_ID;
    }

    const filterSelect = toolbar.querySelector('.simpletwitch-filter-select');
    const optionSignature = filterOptions.map(({ id, name }) => `${id}:${name}`).join('|');
    if (filterSelect.dataset.signature !== optionSignature) {
        filterSelect.replaceChildren(...filterOptions.map(({ id, name }) => createOption(id, name)));
        filterSelect.dataset.signature = optionSignature;
    }
    filterSelect.value = activeFilterId;
}

/**
 * Filtering and lazy-loading layout.
 */

// Applies the active category to both the loaded page cards and the currently rendered sidebar channels.
function applyFilter() {
    let visibleChannelCount = 0;
    let loadedChannelCount = 0;
    const loadedChannelCards = isFollowingPage() ? getLoadedChannelCards() : [];

    const loadedChannelLogins = new Set();

    for (const channelCard of loadedChannelCards) {
        const channelLogin = getChannelLoginFromCard(channelCard);
        if (!channelLogin) {
            continue;
        }

        const assignedCategoryId = getAssignedCategoryId(channelLogin);
        const shouldShowChannel =
            activeFilterId === ALL_CHANNELS_FILTER_ID ||
            (activeFilterId === UNASSIGNED_CHANNELS_FILTER_ID
                ? !assignedCategoryId
                : assignedCategoryId === activeFilterId);
        channelCard.classList.toggle(HIDDEN_CHANNEL_CARD_CLASS, !shouldShowChannel);
        loadedChannelLogins.add(channelLogin);
        loadedChannelCount += 1;
        visibleChannelCount += Number(shouldShowChannel);
    }

    const channelList = loadedChannelCards[0]?.parentElement;
    const paginationTrigger = channelList?.parentElement?.querySelector(`:scope > ${PAGINATION_TRIGGER_SELECTOR}`);
    updateChannelLoading(channelList, paginationTrigger, loadedChannelLogins);

    const channelCountSummary = document.querySelector(`#${PAGE_TOOLBAR_ID} .simpletwitch-summary`);
    if (channelCountSummary) {
        const summaryText =
            channelLoading?.previousTop !== undefined
                ? getMessage('loadingChannels')
                : getMessage('channelCount', [String(visibleChannelCount), String(loadedChannelCount)]);
        if (channelCountSummary.textContent !== summaryText) {
            channelCountSummary.textContent = summaryText;
        }
    }

    for (const channelLink of getSidebarChannelLinks()) {
        const channelLogin = getChannelLoginFromLink(channelLink);
        const assignedCategoryId = getAssignedCategoryId(channelLogin);
        const shouldShowChannel =
            activeFilterId === ALL_CHANNELS_FILTER_ID ||
            (activeFilterId === UNASSIGNED_CHANNELS_FILTER_ID
                ? !assignedCategoryId
                : assignedCategoryId === activeFilterId);
        channelLink.closest('.side-nav-card')?.classList.toggle(HIDDEN_SIDEBAR_CHANNEL_CLASS, !shouldShowChannel);
    }
}

// Keep the headings and controls in place as Twitch scrolls its own list beneath them.
function pinFollowingContent(loading) {
    const { channelList, scroller } = loading;
    const pinnedContent = [];

    for (let element = channelList; element && element !== scroller; element = element.parentElement) {
        for (let sibling = element.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
            sibling.classList.add(PINNED_CONTENT_CLASS);
            pinnedContent.push(sibling);
        }
    }

    loading.pinnedContent = pinnedContent;
    loading.syncScrollOffset = () => {
        scroller.style.setProperty(SCROLL_OFFSET_PROPERTY, `${scroller.scrollTop - loading.previousTop}px`);
    };
    scroller.addEventListener('scroll', loading.syncScrollOffset, { passive: true });
    scroller.classList.add(PRELOADING_CLASS);
    loading.syncScrollOffset();
}

// Briefly back up on a retry so Twitch's trigger can leave and reenter the viewport.
function requestNextChannelBatch(loading, retry = false) {
    const { trigger, scroller } = loading;
    if (retry) {
        scroller.scrollBy({ top: -400, behavior: 'instant' });
        loading.syncScrollOffset();
    }

    loading.scrollTimer = window.setTimeout(() => {
        if (isFollowingPage() && trigger.isConnected && !document.hidden) {
            (trigger.firstElementChild || trigger).scrollIntoView({ block: 'end', behavior: 'instant' });
            loading.syncScrollOffset();
        }
    }, PAGINATION_PROBE_MS);
}

function clearChannelLoadTimers(loading) {
    window.clearTimeout(loading.scrollTimer);
    window.clearTimeout(loading.retryTimer);
    window.clearTimeout(loading.idleTimer);
}

function finishChannelLoading(loading) {
    clearChannelLoadTimers(loading);
    const { scroller, syncScrollOffset, pinnedContent } = loading;
    if (!syncScrollOffset) {
        return;
    }

    scroller.removeEventListener('scroll', syncScrollOffset);
    scroller.classList.remove(PRELOADING_CLASS);
    scroller.style.removeProperty(SCROLL_OFFSET_PROPERTY);
    for (const element of pinnedContent) {
        element.classList.remove(PINNED_CONTENT_CLASS);
    }
    loading.syncScrollOffset = undefined;
    loading.pinnedContent = undefined;
    if (isFollowingPage() && scroller.isConnected) {
        scroller.scrollTo({ top: loading.previousTop, behavior: 'instant' });
    }
    loading.previousTop = undefined;
}

function stopChannelLoading() {
    if (channelLoading) {
        finishChannelLoading(channelLoading);
        channelLoading = undefined;
    }
}

// Tracks new channel logins instead of DOM nodes, so recycled cards can also advance pagination.
function updateChannelLoading(channelList, trigger, loadedLogins) {
    if (!trigger || activeFilterId === ALL_CHANNELS_FILTER_ID) {
        stopChannelLoading();
        return;
    }

    if (document.hidden) {
        return;
    }

    if (channelLoading?.trigger !== trigger || channelLoading.channelList !== channelList) {
        stopChannelLoading();
        const scroller = trigger.closest('[data-a-target="root-scroller"]');
        if (!scroller) {
            return;
        }
        channelLoading = { channelList, trigger, scroller, seenLogins: new Set() };
    }

    const loading = channelLoading;
    const newLogins = [...loadedLogins].filter((login) => !loading.seenLogins.has(login));
    if (newLogins.length === 0 && !loading.paused) {
        return;
    }

    for (const login of newLogins) {
        loading.seenLogins.add(login);
    }

    clearChannelLoadTimers(loading);
    if (loading.previousTop === undefined) {
        loading.previousTop = loading.scroller.scrollTop;
        pinFollowingContent(loading);
    }
    loading.paused = false;
    requestNextChannelBatch(loading);
    loading.retryTimer = window.setTimeout(() => {
        if (isFollowingPage() && trigger.isConnected && !document.hidden) {
            requestNextChannelBatch(loading, true);
        }
    }, CHANNEL_LOAD_RETRY_MS);
    loading.idleTimer = window.setTimeout(() => {
        finishChannelLoading(loading);
        scheduleRender();
    }, CHANNEL_LOAD_IDLE_MS);
}

// Shows transient assignment feedback in the page toolbar without interrupting navigation.
function showStatus(text, isError = false) {
    const statusElement = document.querySelector(`#${PAGE_TOOLBAR_ID} .simpletwitch-status`);
    if (!statusElement) {
        return;
    }

    statusElement.textContent = text;
    statusElement.dataset.error = String(isError);
    window.setTimeout(() => {
        if (statusElement.textContent === text) {
            statusElement.textContent = '';
        }
    }, 2500);
}

/**
 * Render lifecycle and UI cleanup.
 */

// Removes page-specific controls and restores Twitch cards when leaving the route.
function removePageUi() {
    document.getElementById(PAGE_TOOLBAR_ID)?.remove();
    document.querySelectorAll(`.${CATEGORY_SLOT_CLASS}`).forEach((categorySlot) => categorySlot.remove());
    document
        .querySelectorAll(`.${HIDDEN_CHANNEL_CARD_CLASS}`)
        .forEach((channelCard) => channelCard.classList.remove(HIDDEN_CHANNEL_CARD_CLASS));
}

// Reconciles the extension UI with the current route, settings, and Twitch-rendered elements.
function render() {
    isRenderScheduled = false;

    renderSidebarFilter();

    if (isFollowingPage()) {
        renderCards();
        renderToolbar();
    } else {
        removePageUi();
    }

    applyFilter();
}

// Coalesces rapid Twitch updates into at most one render per animation frame.
function scheduleRender() {
    if (isRenderScheduled) {
        return;
    }

    isRenderScheduled = true;
    window.requestAnimationFrame(render);
}

// Loads and normalizes extension settings before invoking the requested rendering continuation.
function loadSettings(callback) {
    chrome.storage.local.get(SETTINGS_STORAGE_KEYS, (storedSettings) => {
        currentSettings = {
            categories: Array.isArray(storedSettings.categories) ? storedSettings.categories : [],
            assignments:
                storedSettings.assignments && typeof storedSettings.assignments === 'object'
                    ? storedSettings.assignments
                    : {},
        };
        for (const [key, className] of Object.entries(SIDEBAR_VISIBILITY_CLASSES)) {
            document.documentElement.classList.toggle(className, storedSettings[key] === true);
        }
        callback();
    });
}

// Identifies mutations caused by our controls so they do not trigger a self-sustaining render loop.
function isExtensionOwnedMutation(mutation) {
    const mutationTarget =
        mutation.target.nodeType === Node.ELEMENT_NODE ? mutation.target : mutation.target.parentElement;
    return Boolean(mutationTarget?.closest(`#${PAGE_TOOLBAR_ID}, #${SIDEBAR_FILTER_ID}, .${CATEGORY_SLOT_CLASS}`));
}

/**
 * Browser event and storage synchronization.
 */

// Watches Twitch's SPA and virtualized lists while ignoring mutations produced by SimpleTwitch itself.
new MutationObserver((mutations) => {
    if (mutations.some((mutation) => !isExtensionOwnedMutation(mutation))) {
        scheduleRender();
    }
}).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['href'],
    childList: true,
    subtree: true,
});

// Rechecks pagination when a background tab becomes visible again.
document.addEventListener('visibilitychange', () => {
    if (document.hidden && channelLoading?.previousTop !== undefined) {
        channelLoading.paused = true;
        finishChannelLoading(channelLoading);
    } else if (!document.hidden) {
        scheduleRender();
    }
});

// Re-renders Twitch immediately after an options page changes local settings.
chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && SETTINGS_STORAGE_KEYS.some((storageKey) => changes[storageKey])) {
        loadSettings(scheduleRender);
    }
});

// Starts the first render only after normalized settings are available.
loadSettings(scheduleRender);
