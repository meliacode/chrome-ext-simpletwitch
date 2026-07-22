/**
 * Route, storage, DOM, and filter constants.
 */

const FOLLOWING_CHANNELS_PATH = '/directory/following/channels';

const SETTINGS_STORAGE_KEYS = ['enabled', 'categories', 'assignments'];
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
const FILTERED_GRID_CLASS = 'simpletwitch-grid-filtering';

/**
 * Render state shared between the page toolbar and sidebar controls.
 */

let currentSettings = { enabled: true, categories: [], assignments: {} };
let activeFilterId = ALL_CHANNELS_FILTER_ID;
let isRenderScheduled = false;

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

    preserveLazyLoadingSpace(loadedChannelCards);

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
        loadedChannelCount += 1;
        visibleChannelCount += Number(shouldShowChannel);
    }

    const channelCountSummary = document.querySelector(`#${PAGE_TOOLBAR_ID} .simpletwitch-summary`);
    if (channelCountSummary) {
        const summaryText = getMessage('channelCount', [String(visibleChannelCount), String(loadedChannelCount)]);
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

// Returns the shared card-grid parent only when every loaded card belongs to the same Twitch grid.
function getChannelCardGrid(loadedChannelCards) {
    if (loadedChannelCards.length === 0) {
        return null;
    }

    const gridCandidate = loadedChannelCards[0].parentElement;
    return gridCandidate && loadedChannelCards.every((channelCard) => channelCard.parentElement === gridCandidate)
        ? gridCandidate
        : null;
}

// Preserves the unfiltered grid height so Twitch's lazy-load sentinel remains reachable while cards are hidden.
function preserveLazyLoadingSpace(loadedChannelCards) {
    const currentChannelGrid = getChannelCardGrid(loadedChannelCards);

    document.querySelectorAll(`.${FILTERED_GRID_CLASS}`).forEach((filteredGrid) => {
        if (filteredGrid !== currentChannelGrid || activeFilterId === ALL_CHANNELS_FILTER_ID) {
            filteredGrid.classList.remove(FILTERED_GRID_CLASS);
            filteredGrid.style.removeProperty('--simpletwitch-lazy-grid-height');
            delete filteredGrid.dataset.simpletwitchCardHeight;
        }
    });

    if (activeFilterId === ALL_CHANNELS_FILTER_ID) {
        return;
    }

    if (!currentChannelGrid) {
        return;
    }

    const measurableCard = loadedChannelCards.find(
        (channelCard) => !channelCard.classList.contains(HIDDEN_CHANNEL_CARD_CLASS)
    );
    const measuredHeight = measurableCard?.getBoundingClientRect().height || 0;
    const rememberedHeight = Number.parseFloat(currentChannelGrid.dataset.simpletwitchCardHeight || '0');
    const cardHeight = measuredHeight || rememberedHeight;

    if (!cardHeight) {
        return;
    }

    currentChannelGrid.dataset.simpletwitchCardHeight = String(cardHeight);
    const gridStyle = window.getComputedStyle(currentChannelGrid);
    const gridColumnCount = Math.max(1, gridStyle.gridTemplateColumns.split(' ').filter(Boolean).length);
    const gridRowGap = Number.parseFloat(gridStyle.rowGap) || 0;
    const unfilteredRowCount = Math.ceil(loadedChannelCards.length / gridColumnCount);
    const unfilteredGridHeight = unfilteredRowCount * cardHeight + Math.max(0, unfilteredRowCount - 1) * gridRowGap;

    currentChannelGrid.style.setProperty('--simpletwitch-lazy-grid-height', `${Math.ceil(unfilteredGridHeight)}px`);
    currentChannelGrid.classList.add(FILTERED_GRID_CLASS);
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

// Removes page-specific injected UI and restores all Twitch cards when leaving the route or disabling the extension.
function removePageUi() {
    document.getElementById(PAGE_TOOLBAR_ID)?.remove();
    document.querySelectorAll(`.${CATEGORY_SLOT_CLASS}`).forEach((categorySlot) => categorySlot.remove());
    document
        .querySelectorAll(`.${HIDDEN_CHANNEL_CARD_CLASS}`)
        .forEach((channelCard) => channelCard.classList.remove(HIDDEN_CHANNEL_CARD_CLASS));
    document.querySelectorAll(`.${FILTERED_GRID_CLASS}`).forEach((filteredGrid) => {
        filteredGrid.classList.remove(FILTERED_GRID_CLASS);
        filteredGrid.style.removeProperty('--simpletwitch-lazy-grid-height');
        delete filteredGrid.dataset.simpletwitchCardHeight;
    });
}

// Removes the global sidebar filter and unhides every sidebar channel.
function removeSidebarUi() {
    document.getElementById(SIDEBAR_FILTER_ID)?.remove();
    document
        .querySelectorAll(`.${HIDDEN_SIDEBAR_CHANNEL_CLASS}`)
        .forEach((sidebarChannel) => sidebarChannel.classList.remove(HIDDEN_SIDEBAR_CHANNEL_CLASS));
}

// Reconciles the extension UI with the current route, settings, and Twitch-rendered elements.
function render() {
    isRenderScheduled = false;

    if (!currentSettings.enabled) {
        removePageUi();
        removeSidebarUi();
        return;
    }

    renderSidebarFilter();

    if (isFollowingPage()) {
        renderCards();
        renderToolbar();
    } else {
        removePageUi();
    }

    applyFilter();
}

// Coalesces rapid Twitch mutations and scroll events into at most one render per animation frame.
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
            enabled: storedSettings.enabled !== false,
            categories: Array.isArray(storedSettings.categories) ? storedSettings.categories : [],
            assignments:
                storedSettings.assignments && typeof storedSettings.assignments === 'object'
                    ? storedSettings.assignments
                    : {},
        };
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

// Recalculates responsive grid dimensions and processes lazy-loaded cards reached during scrolling.
window.addEventListener('resize', scheduleRender, { passive: true });
window.addEventListener('scroll', scheduleRender, { capture: true, passive: true });

// Re-renders Twitch immediately after an options page changes local settings.
chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && SETTINGS_STORAGE_KEYS.some((storageKey) => changes[storageKey])) {
        loadSettings(scheduleRender);
    }
});

// Starts the first render only after normalized settings are available.
loadSettings(scheduleRender);
