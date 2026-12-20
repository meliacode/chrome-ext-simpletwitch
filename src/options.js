/**
 * Options-page DOM references.
 */

const alertElement = document.getElementById('stw-alert');
const categoriesListElement = document.getElementById('stw-categories-list');
const categoryFormElement = document.getElementById('stw-category-form');
const categoryNameElement = document.getElementById('stw-category-name');
const sidebarSettingInputs = [...document.querySelectorAll('[data-sidebar-setting]')];

/**
 * Localization and user feedback.
 */

// Resolves an English extension message and falls back to its key when it is missing.
function getMessage(key, substitutions) {
    return chrome.i18n.getMessage(key, substitutions) || key;
}

// Applies localized strings and metadata to the static options-page markup.
function localizePage() {
    document.documentElement.lang = 'en';
    document.title = getMessage('optionsTitle');
    document.querySelectorAll('[data-i18n]').forEach((element) => {
        element.textContent = getMessage(element.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
        element.placeholder = getMessage(element.dataset.i18nPlaceholder);
    });
}

// Displays a temporary success or error message without blocking the category workflow.
function showAlert(text, state = 'success') {
    alertElement.textContent = text;
    alertElement.dataset.state = state;
    window.clearTimeout(showAlert.timeoutId);
    showAlert.timeoutId = window.setTimeout(() => {
        alertElement.textContent = '';
        delete alertElement.dataset.state;
    }, 3500);
}

/**
 * Storage access and category data helpers.
 */

// Reads settings through one normalization point so every caller receives safe defaults.
function readSettings(callback) {
    chrome.storage.local.get(['categories', 'assignments'], (stored) => {
        callback({
            categories: Array.isArray(stored.categories) ? stored.categories : [],
            assignments: stored.assignments && typeof stored.assignments === 'object' ? stored.assignments : {},
        });
    });
}

// Persists a partial settings update and reports the result before running an optional continuation.
function saveSettings(values, successMessage, callback) {
    chrome.storage.local.set(values, () => {
        if (chrome.runtime.lastError) {
            showAlert(chrome.runtime.lastError.message, 'error');
            return;
        }
        showAlert(successMessage);
        callback?.();
    });
}

// Trims user input and collapses repeated whitespace for stable duplicate comparisons.
function normalizeName(name) {
    return name.trim().replace(/\s+/g, ' ');
}

// Creates a stable category identifier with a fallback for browsers without randomUUID support.
function createCategoryId() {
    return globalThis.crypto?.randomUUID?.() || `category-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// Checks category-name uniqueness while optionally excluding the category currently being renamed.
function hasDuplicateCategoryName(categories, name, excludedCategoryId = '') {
    return categories.some(
        (category) =>
            category.id !== excludedCategoryId &&
            category.name.localeCompare(name, undefined, { sensitivity: 'base' }) === 0
    );
}

// Counts channels assigned to a category for the options-page summary and delete confirmation.
function countAssignments(assignments, categoryIdToCount) {
    return Object.values(assignments).filter((id) => id === categoryIdToCount).length;
}

/**
 * Category-list rendering and editing.
 */

// Builds one category row and wires its rename and delete actions to current stored state.
function createCategoryItem(category, categories, assignments) {
    const item = document.createElement('li');
    item.className = 'stw-category-item';

    const details = document.createElement('div');
    details.className = 'stw-category-details';
    const name = document.createElement('strong');
    name.textContent = category.name;
    const count = document.createElement('small');
    count.textContent = getMessage('assignedChannelCount', String(countAssignments(assignments, category.id)));
    details.append(name, count);

    const actions = document.createElement('div');
    actions.className = 'stw-category-actions';
    const rename = document.createElement('button');
    rename.type = 'button';
    rename.className = 'stw-category-action';
    rename.textContent = getMessage('rename');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'stw-category-action';
    remove.dataset.variant = 'danger';
    remove.textContent = getMessage('delete');

    rename.addEventListener('click', () => {
        const editor = document.createElement('form');
        editor.className = 'stw-edit-form';
        const input = document.createElement('input');
        input.value = category.name;
        input.maxLength = 40;
        input.setAttribute('aria-label', getMessage('categoryName'));
        const saveButton = document.createElement('button');
        saveButton.type = 'submit';
        saveButton.dataset.variant = 'primary';
        saveButton.textContent = getMessage('save');
        const cancelButton = document.createElement('button');
        cancelButton.type = 'button';
        cancelButton.textContent = getMessage('cancel');
        cancelButton.addEventListener('click', () => renderCategories(categories, assignments));
        editor.append(input, saveButton, cancelButton);
        item.replaceChildren(editor);
        input.focus();
        input.select();

        editor.addEventListener('submit', (event) => {
            event.preventDefault();
            const nextName = normalizeName(input.value);
            if (!nextName) {
                showAlert(getMessage('nameRequired'), 'error');
                return;
            }
            readSettings(({ categories: currentCategories, assignments: currentAssignments }) => {
                if (hasDuplicateCategoryName(currentCategories, nextName, category.id)) {
                    showAlert(getMessage('duplicateCategory', nextName), 'error');
                    return;
                }
                const nextCategories = currentCategories.map((entry) =>
                    entry.id === category.id ? { ...entry, name: nextName } : entry
                );
                saveSettings({ categories: nextCategories }, getMessage('categoryRenamed'), () =>
                    renderCategories(nextCategories, currentAssignments)
                );
            });
        });
    });

    remove.addEventListener('click', () => {
        readSettings(({ categories: currentCategories, assignments: currentAssignments }) => {
            const assignedCount = countAssignments(currentAssignments, category.id);
            if (!window.confirm(getMessage('confirmDelete', [category.name, String(assignedCount)]))) {
                return;
            }
            const nextCategories = currentCategories.filter(({ id }) => id !== category.id);
            const nextAssignments = Object.fromEntries(
                Object.entries(currentAssignments).filter(([, assignedId]) => assignedId !== category.id)
            );
            saveSettings(
                { categories: nextCategories, assignments: nextAssignments },
                getMessage('categoryDeleted'),
                () => renderCategories(nextCategories, nextAssignments)
            );
        });
    });

    actions.append(rename, remove);
    item.append(details, actions);
    return item;
}

// Renders the sorted category list or an instructional empty state when no category exists.
function renderCategories(categories, assignments) {
    categoriesListElement.replaceChildren();

    if (categories.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'stw-empty';
        empty.innerHTML = `<span aria-hidden="true">◇</span><strong>${getMessage('noCategories')}</strong><small>${getMessage('noCategoriesHint')}</small>`;
        categoriesListElement.append(empty);
        return;
    }

    [...categories]
        .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }))
        .forEach((category) => categoriesListElement.append(createCategoryItem(category, categories, assignments)));
}

/**
 * Form and storage event handlers.
 */

// Validates and creates a category from the options-page form.
categoryFormElement.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = normalizeName(categoryNameElement.value);

    if (!name) {
        showAlert(getMessage('nameRequired'), 'error');
        return;
    }

    readSettings(({ categories, assignments }) => {
        if (hasDuplicateCategoryName(categories, name)) {
            showAlert(getMessage('duplicateCategory', name), 'error');
            return;
        }

        const nextCategories = [...categories, { id: createCategoryId(), name }];
        saveSettings({ categories: nextCategories }, getMessage('categoryAdded', name), () => {
            categoryNameElement.value = '';
            categoryNameElement.focus();
            renderCategories(nextCategories, assignments);
        });
    });
});

for (const input of sidebarSettingInputs) {
    const key = input.dataset.sidebarSetting;
    input.addEventListener('change', async () => {
        try {
            await chrome.storage.local.set({ [key]: input.checked });
        } catch (error) {
            showAlert(error.message, 'error');
            const stored = await chrome.storage.local.get(key);
            input.checked = stored[key] === true;
        }
    });
}

/**
 * Options-page initialization.
 */

// Initializes the localized page and its first settings snapshot.
localizePage();
document.getElementById('stw-version').textContent = `v${chrome.runtime.getManifest().version}`;
readSettings(({ categories, assignments }) => {
    renderCategories(categories, assignments);
});

// Missing sidebar preferences default to showing Twitch's sections.
chrome.storage.local.get(
    sidebarSettingInputs.map((input) => input.dataset.sidebarSetting),
    (stored) => {
        for (const input of sidebarSettingInputs) {
            input.checked = stored[input.dataset.sidebarSetting] === true;
            input.disabled = false;
        }
    }
);

// Keeps multiple open options pages synchronized unless the user is actively renaming a category.
chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') {
        return;
    }

    for (const input of sidebarSettingInputs) {
        const change = changes[input.dataset.sidebarSetting];
        if (change) {
            input.checked = change.newValue === true;
        }
    }

    if (!changes.categories && !changes.assignments) {
        return;
    }

    readSettings(({ categories, assignments }) => {
        if (!document.querySelector('.stw-edit-form')) {
            renderCategories(categories, assignments);
        }
    });
});
