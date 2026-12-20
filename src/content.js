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
};

/**
 * Render state shared between the page toolbar and sidebar controls.
 */

let currentSettings = { categories: [], categoryIds: new Set(), assignments: {} };
let activeFilterId = ALL_CHANNELS_FILTER_ID;
let isRenderScheduled = false;
const pagination = globalThis.createFollowingPagination(isFollowingPage, scheduleRender);

/**
 * General localization, route, and category helpers.
 */

// Resolves an English extension message and falls back to its key when it is missing.
function getMessage(key, substitutions) {
    return chrome.i18n.getMessage(key, substitutions) || key;
}

// Builds a selector for a SimpleTwitch element role.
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

// Extracts a login only from a Twitch link with a single path segment.
function getChannelLoginFromLink(channelLink) {
    try {
        const channelUrl = new URL(channelLink.href, window.location.origin);
        const pathSegments = channelUrl.pathname.split('/').filter(Boolean);
        if (channelUrl.hostname === window.location.hostname && pathSegments.length === 1) {
            return decodeURIComponent(pathSegments[0]).toLocaleLowerCase('en-US');
        }
    } catch {
        // Twitch can render links whose paths are not valid encoded channel logins.
    }
    return '';
}

// Finds the login from the links Twitch provides in the native channel card.
function getChannelLoginFromCard(channelCard) {
    for (const link of channelCard.querySelectorAll(TWITCH_SELECTORS.channelLink)) {
        const login = getChannelLoginFromLink(link);
        if (login) {
            return login;
        }
    }
    return '';
}

// Resolves each loaded card's login once per render for its selector and filter.
function getLoadedChannelCards() {
    return [...document.querySelectorAll(TWITCH_SELECTORS.channelCard)].map((channelCard) => ({
        channelCard,
        channelLogin: getChannelLoginFromCard(channelCard),
    }));
}

// Returns a channel's assigned category only while that category still exists.
function getAssignedCategoryId(channelLogin) {
    const assignedCategoryId = currentSettings.assignments[channelLogin];
    return currentSettings.categoryIds.has(assignedCategoryId) ? assignedCategoryId : '';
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

    for (const category of currentSettings.categories) {
        categorySelect.append(createOption(category.id, category.name));
    }

    categorySelect.value = getAssignedCategoryId(channelLogin);
    categorySelect.addEventListener('change', () => setChannelAssignment(channelLogin, categorySelect.value));
    return categorySelect;
}

// Hydrates every currently loaded card and removes selectors entirely when no category exists.
function renderCards(loadedCards) {
    if (currentSettings.categories.length === 0) {
        document
            .querySelectorAll(elementSelector(ELEMENTS.categorySlot))
            .forEach((categorySlot) => categorySlot.remove());
        return;
    }

    const expectedCategoryIds = ['', ...currentSettings.categories.map(({ id }) => id)];

    for (const { channelCard, channelLogin } of loadedCards) {
        const userCardModal = channelCard.querySelector(TWITCH_SELECTORS.userCard);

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
        ...currentSettings.categories,
        { id: UNASSIGNED_CHANNELS_FILTER_ID, name: getMessage('unassigned') },
    ];
}

// Updates either filter without rebuilding its dropdown while categories are unchanged.
function syncFilterSelect(select) {
    const options = getFilterOptions();
    if (!options.some(({ id }) => id === activeFilterId)) {
        activeFilterId = ALL_CHANNELS_FILTER_ID;
    }
    const signature = JSON.stringify(options);
    if (select.dataset.stwSignature !== signature) {
        select.replaceChildren(...options.map(({ id, name }) => createOption(id, name)));
        select.dataset.stwSignature = signature;
    }
    select.value = activeFilterId;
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

    const filterSelect = sidebarFilter.querySelector(elementSelector(ELEMENTS.sidebarSelect));
    syncFilterSelect(filterSelect);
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

    syncFilterSelect(toolbar.querySelector(elementSelector(ELEMENTS.filterSelect)));
}

/**
 * Filtering and lazy-loading layout.
 */

// Shares the category match rules between the Following page and the sidebar.
function matchesActiveFilter(channelLogin) {
    if (activeFilterId === ALL_CHANNELS_FILTER_ID) {
        return true;
    }
    const categoryId = getAssignedCategoryId(channelLogin);
    return activeFilterId === UNASSIGNED_CHANNELS_FILTER_ID ? !categoryId : categoryId === activeFilterId;
}

// Applies the active category to both the loaded page cards and the currently rendered sidebar channels.
function applyFilter(loadedCards = isFollowingPage() ? getLoadedChannelCards() : []) {
    let visibleChannelCount = 0;
    let loadedChannelCount = 0;

    const loadedChannelLogins = new Set();

    for (const { channelCard, channelLogin } of loadedCards) {
        if (!channelLogin) {
            continue;
        }

        const shouldShowChannel = matchesActiveFilter(channelLogin);
        channelCard.toggleAttribute(STATE_ATTRIBUTES.hiddenChannelCard, !shouldShowChannel);
        loadedChannelLogins.add(channelLogin);
        loadedChannelCount += 1;
        visibleChannelCount += Number(shouldShowChannel);
    }

    const channelList = loadedCards[0]?.channelCard.parentElement;
    pagination.update(channelList, loadedChannelLogins, activeFilterId !== ALL_CHANNELS_FILTER_ID);

    const channelCountSummary = document.querySelector(elementSelector(ELEMENTS.summary));
    if (channelCountSummary) {
        const summaryText = pagination.isLoading
            ? getMessage('loadingChannels')
            : getMessage('channelCount', [String(visibleChannelCount), String(loadedChannelCount)]);
        if (channelCountSummary.textContent !== summaryText) {
            channelCountSummary.textContent = summaryText;
        }
    }

    for (const channelLink of getSidebarChannelLinks()) {
        const channelLogin = getChannelLoginFromLink(channelLink);
        const shouldShowChannel = matchesActiveFilter(channelLogin);
        channelLink
            .closest(TWITCH_SELECTORS.sidebarCard)
            ?.toggleAttribute(STATE_ATTRIBUTES.hiddenSidebarChannel, !shouldShowChannel);
    }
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

    const followingPage = isFollowingPage();
    const loadedCards = followingPage ? getLoadedChannelCards() : [];
    if (followingPage) {
        renderCards(loadedCards);
        renderToolbar();
    } else {
        removePageUi();
    }

    applyFilter(loadedCards);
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
        const categories = Array.isArray(storedSettings.categories) ? [...storedSettings.categories] : [];
        categories.sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }));
        currentSettings = {
            categories,
            categoryIds: new Set(categories.map(({ id }) => id)),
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
