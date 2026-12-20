/**
 * Route, storage, DOM, and filter constants.
 */

const FOLLOWING_CHANNELS_PATH = '/directory/following/channels';

const SIDEBAR_VISIBILITY_ATTRIBUTES = {
    hideSidebarLiveChannels: 'data-stw-hide-sidebar-live',
    hideSidebarRecommendedCategories: 'data-stw-hide-sidebar-categories',
    hideSidebarViewerRecommendations: 'data-stw-hide-sidebar-viewer-recommendations',
};
const assignmentStorage = globalThis.assignmentStorage;
const SETTINGS_STORAGE_KEYS = ['categories', ...Object.keys(SIDEBAR_VISIBILITY_ATTRIBUTES)];
const ALL_CHANNELS_FILTER_ID = '__all__';
const UNASSIGNED_CHANNELS_FILTER_ID = '__unassigned__';

const TWITCH_SELECTORS = {
    channelCard: '.channel-follow-listing--card',
    userCard: '[data-a-target="user-card-modal"]',
    channelLink: '[data-a-target="user-card-modal"] a[href]',
    followingHeader: '[data-a-target="following-channels-header"]',
    followingFallbackHeading: 'h1, h2',
    main: 'main',
    followedSidebarLink: 'a[data-test-selector="followed-channel"]',
    sidebarSection: '.side-nav-section',
    followedSidebarHeader: '.followed-side-nav-header',
    expandedSidebarHeader: '[data-a-target="side-nav-header-expanded"]',
    sidebarCard: '.side-nav-card',
    paginationTrigger: ':scope > .scrollable-trigger__wrapper',
    rootScroller: '[data-a-target="root-scroller"]',
};

const ELEMENT_ATTRIBUTE = 'data-stw-element';
const ELEMENTS = {
    categorySlot: 'category-slot',
    categorySelect: 'category-select',
    sidebarFilter: 'sidebar-filter',
    sidebarSelect: 'sidebar-select',
    toolbar: 'toolbar',
    filterSelect: 'filter-select',
    summary: 'summary',
    status: 'status',
};

const STYLE_CLASSES = {
    categorySlot: 'simpletwitch-category-slot',
    categorySelect: 'simpletwitch-category-select',
    sidebarFilter: 'simpletwitch-sidebar-filter',
    sidebarSelect: 'simpletwitch-sidebar-select',
    toolbar: 'simpletwitch-toolbar',
    brand: 'simpletwitch-brand',
    toolbarControls: 'simpletwitch-toolbar-controls',
    filterLabel: 'simpletwitch-filter-label',
    filterSelect: 'simpletwitch-filter-select',
    summary: 'simpletwitch-summary',
    status: 'simpletwitch-status',
    manage: 'simpletwitch-manage',
};

const STATE_ATTRIBUTES = {
    hiddenChannelCard: 'data-stw-hidden-channel-card',
    hiddenSidebarChannel: 'data-stw-hidden-sidebar-channel',
    preloading: 'data-stw-preloading',
    pinnedContent: 'data-stw-pagination-pinned',
};
const CHANNEL_LOAD_RETRY_MS = 1500;
const CHANNEL_LOAD_IDLE_MS = 6000;
const PAGINATION_PROBE_MS = 120;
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

function elementSelector(element) {
    return `[${ELEMENT_ATTRIBUTE}="${element}"]`;
}

const OWNED_ELEMENT_SELECTOR = [ELEMENTS.toolbar, ELEMENTS.sidebarFilter, ELEMENTS.categorySlot]
    .map(elementSelector)
    .join(', ');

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
    const candidateLinks = channelCard.querySelectorAll(TWITCH_SELECTORS.channelLink);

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
    return [...document.querySelectorAll(TWITCH_SELECTORS.channelCard)];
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
async function setChannelAssignment(channelLogin, categoryId) {
    try {
        await assignmentStorage.request({ type: 'setChannelCategory', channel: channelLogin, categoryId });
        showStatus(getMessage('assignmentSaved'));
    } catch (error) {
        showStatus(error.message, true);
        loadSettings(scheduleRender);
    }
}

// Builds the category selector injected at the top of one followed-channel card.
function createCategorySelect(channelLogin) {
    const categorySelect = document.createElement('select');
    categorySelect.className = STYLE_CLASSES.categorySelect;
    categorySelect.setAttribute(ELEMENT_ATTRIBUTE, ELEMENTS.categorySelect);
    categorySelect.dataset.stwChannelLogin = channelLogin;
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
        document
            .querySelectorAll(elementSelector(ELEMENTS.categorySlot))
            .forEach((categorySlot) => categorySlot.remove());
        return;
    }

    const expectedCategoryIds = ['', ...getSortedCategories().map(({ id }) => id)];

    for (const channelCard of getLoadedChannelCards()) {
        const userCardModal = channelCard.querySelector(TWITCH_SELECTORS.userCard);
        const channelLogin = getChannelLoginFromCard(channelCard);

        if (!userCardModal || !channelLogin) {
            continue;
        }

        let categorySlot = channelCard.querySelector(elementSelector(ELEMENTS.categorySlot));

        if (!categorySlot) {
            categorySlot = document.createElement('div');
            categorySlot.className = STYLE_CLASSES.categorySlot;
            categorySlot.setAttribute(ELEMENT_ATTRIBUTE, ELEMENTS.categorySlot);
            categorySlot.addEventListener('click', (event) => event.stopPropagation());
            userCardModal.append(categorySlot);
        }

        const existingSelect = categorySlot.querySelector(elementSelector(ELEMENTS.categorySelect));
        const renderedCategoryIds = existingSelect ? [...existingSelect.options].map(({ value }) => value) : [];
        const isSelectCurrent =
            existingSelect?.dataset.stwChannelLogin === channelLogin &&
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
    return (
        document.querySelector(TWITCH_SELECTORS.followedSidebarLink)?.closest(TWITCH_SELECTORS.sidebarSection) || null
    );
}

// Returns the followed-channel links currently rendered in Twitch's virtualized sidebar.
function getSidebarChannelLinks() {
    const sidebarSection = getSidebarSection();
    return sidebarSection ? [...sidebarSection.querySelectorAll(TWITCH_SELECTORS.followedSidebarLink)] : [];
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
    sidebarFilter.setAttribute(ELEMENT_ATTRIBUTE, ELEMENTS.sidebarFilter);
    sidebarFilter.className = STYLE_CLASSES.sidebarFilter;

    const filterSelect = document.createElement('select');
    filterSelect.className = STYLE_CLASSES.sidebarSelect;
    filterSelect.setAttribute(ELEMENT_ATTRIBUTE, ELEMENTS.sidebarSelect);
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
        document.querySelector(elementSelector(ELEMENTS.sidebarFilter))?.remove();
        return;
    }

    let sidebarFilter = document.querySelector(elementSelector(ELEMENTS.sidebarFilter));
    if (!sidebarFilter) {
        sidebarFilter = createSidebarFilter();
        const sidebarHeader =
            sidebarSection.querySelector(TWITCH_SELECTORS.followedSidebarHeader) || sidebarSection.firstElementChild;
        sidebarHeader?.insertAdjacentElement('afterend', sidebarFilter);
    }

    sidebarFilter.hidden = !sidebarSection.querySelector(TWITCH_SELECTORS.expandedSidebarHeader);

    const filterOptions = getFilterOptions();
    if (!filterOptions.some(({ id }) => id === activeFilterId)) {
        activeFilterId = ALL_CHANNELS_FILTER_ID;
    }

    const filterSelect = sidebarFilter.querySelector(elementSelector(ELEMENTS.sidebarSelect));
    const optionSignature = filterOptions.map(({ id, name }) => `${id}:${name}`).join('|');
    if (filterSelect.dataset.stwSignature !== optionSignature) {
        filterSelect.replaceChildren(...filterOptions.map(({ id, name }) => createOption(id, name)));
        filterSelect.dataset.stwSignature = optionSignature;
    }
    filterSelect.value = activeFilterId;
    filterSelect.disabled = currentSettings.categories.length === 0;
}

/**
 * Following Channels page toolbar.
 */

// Finds a stable insertion point for the page toolbar across Twitch layout experiments.
function findToolbarAnchor() {
    const followingChannelsHeader = document.querySelector(TWITCH_SELECTORS.followingHeader);
    if (followingChannelsHeader) {
        return followingChannelsHeader;
    }

    const firstChannelCard = document.querySelector(TWITCH_SELECTORS.channelCard);
    const mainHeading = firstChannelCard
        ?.closest(TWITCH_SELECTORS.main)
        ?.querySelector(TWITCH_SELECTORS.followingFallbackHeading);
    return mainHeading || null;
}

// Builds the Following Channels toolbar containing the shared filter, count, status, and options shortcut.
function createToolbar() {
    const toolbar = document.createElement('section');
    toolbar.setAttribute(ELEMENT_ATTRIBUTE, ELEMENTS.toolbar);
    toolbar.className = STYLE_CLASSES.toolbar;
    toolbar.setAttribute('aria-label', getMessage('extensionName'));

    const brand = document.createElement('div');
    brand.className = STYLE_CLASSES.brand;
    brand.innerHTML = '<span aria-hidden="true">◆</span><strong>SimpleTwitch</strong>';

    const controls = document.createElement('div');
    controls.className = STYLE_CLASSES.toolbarControls;

    const filterLabel = document.createElement('label');
    filterLabel.className = STYLE_CLASSES.filterLabel;
    filterLabel.textContent = getMessage('filterLabel');

    const filterSelect = document.createElement('select');
    filterSelect.className = STYLE_CLASSES.filterSelect;
    filterSelect.setAttribute(ELEMENT_ATTRIBUTE, ELEMENTS.filterSelect);
    filterSelect.setAttribute('aria-label', getMessage('filterLabel'));
    filterSelect.addEventListener('change', () => {
        activeFilterId = filterSelect.value;
        renderSidebarFilter();
        applyFilter();
    });
    filterLabel.append(filterSelect);

    const summary = document.createElement('span');
    summary.className = STYLE_CLASSES.summary;
    summary.setAttribute(ELEMENT_ATTRIBUTE, ELEMENTS.summary);
    summary.setAttribute('aria-live', 'polite');

    const status = document.createElement('span');
    status.className = STYLE_CLASSES.status;
    status.setAttribute(ELEMENT_ATTRIBUTE, ELEMENTS.status);
    status.setAttribute('role', 'status');

    const manage = document.createElement('button');
    manage.type = 'button';
    manage.className = STYLE_CLASSES.manage;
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

    let toolbar = document.querySelector(elementSelector(ELEMENTS.toolbar));
    if (!toolbar) {
        toolbar = createToolbar();
        toolbarAnchor.insertAdjacentElement('afterend', toolbar);
    }

    const filterOptions = getFilterOptions();
    if (!filterOptions.some(({ id }) => id === activeFilterId)) {
        activeFilterId = ALL_CHANNELS_FILTER_ID;
    }

    const filterSelect = toolbar.querySelector(elementSelector(ELEMENTS.filterSelect));
    const optionSignature = filterOptions.map(({ id, name }) => `${id}:${name}`).join('|');
    if (filterSelect.dataset.stwSignature !== optionSignature) {
        filterSelect.replaceChildren(...filterOptions.map(({ id, name }) => createOption(id, name)));
        filterSelect.dataset.stwSignature = optionSignature;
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
        channelCard.toggleAttribute(STATE_ATTRIBUTES.hiddenChannelCard, !shouldShowChannel);
        loadedChannelLogins.add(channelLogin);
        loadedChannelCount += 1;
        visibleChannelCount += Number(shouldShowChannel);
    }

    const channelList = loadedChannelCards[0]?.parentElement;
    const paginationTrigger = channelList?.parentElement?.querySelector(TWITCH_SELECTORS.paginationTrigger);
    updateChannelLoading(channelList, paginationTrigger, loadedChannelLogins);

    const channelCountSummary = document.querySelector(elementSelector(ELEMENTS.summary));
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
        channelLink
            .closest(TWITCH_SELECTORS.sidebarCard)
            ?.toggleAttribute(STATE_ATTRIBUTES.hiddenSidebarChannel, !shouldShowChannel);
    }
}

// Keep the headings and controls in place as Twitch scrolls its own list beneath them.
function pinFollowingContent(loading) {
    const { channelList, scroller } = loading;
    const pinnedContent = [];

    for (let element = channelList; element && element !== scroller; element = element.parentElement) {
        for (let sibling = element.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
            sibling.setAttribute(STATE_ATTRIBUTES.pinnedContent, '');
            pinnedContent.push(sibling);
        }
    }

    loading.pinnedContent = pinnedContent;
    loading.syncScrollOffset = () => {
        scroller.style.setProperty(SCROLL_OFFSET_PROPERTY, `${scroller.scrollTop - loading.previousTop}px`);
    };
    scroller.addEventListener('scroll', loading.syncScrollOffset, { passive: true });
    scroller.setAttribute(STATE_ATTRIBUTES.preloading, '');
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
    scroller.removeAttribute(STATE_ATTRIBUTES.preloading);
    scroller.style.removeProperty(SCROLL_OFFSET_PROPERTY);
    for (const element of pinnedContent) {
        element.removeAttribute(STATE_ATTRIBUTES.pinnedContent);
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
        const scroller = trigger.closest(TWITCH_SELECTORS.rootScroller);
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
    const statusElement = document.querySelector(elementSelector(ELEMENTS.status));
    if (!statusElement) {
        return;
    }

    statusElement.textContent = text;
    statusElement.dataset.stwError = String(isError);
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
    document.querySelector(elementSelector(ELEMENTS.toolbar))?.remove();
    document.querySelectorAll(elementSelector(ELEMENTS.categorySlot)).forEach((categorySlot) => categorySlot.remove());
    document
        .querySelectorAll(`[${STATE_ATTRIBUTES.hiddenChannelCard}]`)
        .forEach((channelCard) => channelCard.removeAttribute(STATE_ATTRIBUTES.hiddenChannelCard));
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
    chrome.storage.local.get([...SETTINGS_STORAGE_KEYS, ...assignmentStorage.keys], (storedSettings) => {
        currentSettings = {
            categories: Array.isArray(storedSettings.categories) ? storedSettings.categories : [],
            assignments: assignmentStorage.read(storedSettings),
        };
        for (const [key, attribute] of Object.entries(SIDEBAR_VISIBILITY_ATTRIBUTES)) {
            document.documentElement.toggleAttribute(attribute, storedSettings[key] === true);
        }
        callback();
    });
}

// Identifies mutations caused by our controls so they do not trigger a self-sustaining render loop.
function isExtensionOwnedMutation(mutation) {
    const mutationTarget =
        mutation.target.nodeType === Node.ELEMENT_NODE ? mutation.target : mutation.target.parentElement;
    return Boolean(mutationTarget?.closest(OWNED_ELEMENT_SELECTOR));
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
    if (
        areaName === 'local' &&
        (assignmentStorage.isChange(changes) || SETTINGS_STORAGE_KEYS.some((storageKey) => changes[storageKey]))
    ) {
        loadSettings(scheduleRender);
    }
});

// Starts the first render only after normalized settings are available.
loadSettings(scheduleRender);
