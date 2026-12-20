/**
 * Options-page DOM references.
 */

const assignmentStorage = globalThis.assignmentStorage;

const CATEGORY_EDITOR_ROLE = 'category-editor';
const DOM_SELECTORS = {
    alert: '[data-stw-element="alert"]',
    version: '[data-stw-element="version"]',
    categoriesList: '[data-stw-element="categories-list"]',
    categoryForm: '[data-stw-element="category-form"]',
    categoryName: '[data-stw-element="category-name"]',
    categoryEditor: `[data-stw-element="${CATEGORY_EDITOR_ROLE}"]`,
    sidebarSetting: '[data-stw-sidebar-setting]',
};

const STYLE_CLASSES = {
    categoryItem: 'stw-category-item',
    categoryDetails: 'stw-category-details',
    categoryActions: 'stw-category-actions',
    categoryAction: 'stw-category-action',
    categoryEditor: 'stw-edit-form',
    emptyItem: 'stw-empty',
};

const alertElement = document.querySelector(DOM_SELECTORS.alert);
const categoriesListElement = document.querySelector(DOM_SELECTORS.categoriesList);
const categoryFormElement = document.querySelector(DOM_SELECTORS.categoryForm);
const categoryNameElement = document.querySelector(DOM_SELECTORS.categoryName);
const sidebarSettingInputs = [...document.querySelectorAll(DOM_SELECTORS.sidebarSetting)];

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
    alertElement.dataset.stwAlertState = state;
    window.clearTimeout(showAlert.timeoutId);
    showAlert.timeoutId = window.setTimeout(() => {
        alertElement.textContent = '';
        delete alertElement.dataset.stwAlertState;
    }, 3500);
}

/**
 * Storage access and category data helpers.
 */

// Reads settings through one normalization point so every caller receives safe defaults.
function readSettings(callback) {
    chrome.storage.local.get(['categories', ...assignmentStorage.keys], (stored) => {
        callback({
            categories: Array.isArray(stored.categories) ? stored.categories : [],
            assignments: assignmentStorage.read(stored),
        });
    });
}

// Applies a category edit through the service worker and refreshes the saved categories.
async function saveCategory(message, successMessage, callback) {
    try {
        await assignmentStorage.request(message);
        showAlert(successMessage);
        callback?.();
        readSettings(({ categories, assignments }) => renderCategories(categories, assignments));
    } catch (error) {
        showAlert(error.message, 'error');
    }
}

// Trims user input and collapses repeated whitespace for stable duplicate comparisons.
function normalizeName(name) {
    return name.trim().replace(/\s+/g, ' ');
}

// Creates a stable category identifier with a fallback for browsers without randomUUID support.
function createCategoryId() {
    return globalThis.crypto?.randomUUID?.() || `category-${Date.now()}-${Math.random().toString(36).slice(2)}`;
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
    item.className = STYLE_CLASSES.categoryItem;

    const details = document.createElement('div');
    details.className = STYLE_CLASSES.categoryDetails;
    const name = document.createElement('strong');
    name.textContent = category.name;
    const count = document.createElement('small');
    count.textContent = getMessage('assignedChannelCount', String(countAssignments(assignments, category.id)));
    details.append(name, count);

    const actions = document.createElement('div');
    actions.className = STYLE_CLASSES.categoryActions;
    const rename = document.createElement('button');
    rename.type = 'button';
    rename.className = STYLE_CLASSES.categoryAction;
    rename.textContent = getMessage('rename');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = STYLE_CLASSES.categoryAction;
    remove.dataset.stwVariant = 'danger';
    remove.textContent = getMessage('delete');

    rename.addEventListener('click', () => {
        const editor = document.createElement('form');
        editor.className = STYLE_CLASSES.categoryEditor;
        editor.dataset.stwElement = CATEGORY_EDITOR_ROLE;
        const input = document.createElement('input');
        input.value = category.name;
        input.maxLength = 40;
        input.setAttribute('aria-label', getMessage('categoryName'));
        const saveButton = document.createElement('button');
        saveButton.type = 'submit';
        saveButton.dataset.stwVariant = 'primary';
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
            saveCategory(
                { type: 'renameCategory', categoryId: category.id, name: nextName },
                getMessage('categoryRenamed')
            );
        });
    });

    remove.addEventListener('click', () => {
        readSettings(({ assignments: currentAssignments }) => {
            const assignedCount = countAssignments(currentAssignments, category.id);
            if (window.confirm(getMessage('confirmDelete', [category.name, String(assignedCount)]))) {
                saveCategory({ type: 'deleteCategory', categoryId: category.id }, getMessage('categoryDeleted'));
            }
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
        empty.className = STYLE_CLASSES.emptyItem;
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

    saveCategory(
        { type: 'addCategory', categoryId: createCategoryId(), name },
        getMessage('categoryAdded', name),
        () => {
            categoryNameElement.value = '';
            categoryNameElement.focus();
        }
    );
});

for (const input of sidebarSettingInputs) {
    const key = input.dataset.stwSidebarSetting;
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
document.querySelector(DOM_SELECTORS.version).textContent = `v${chrome.runtime.getManifest().version}`;
readSettings(({ categories, assignments }) => {
    renderCategories(categories, assignments);
});

// Missing sidebar preferences default to showing Twitch's sections.
chrome.storage.local.get(
    sidebarSettingInputs.map((input) => input.dataset.stwSidebarSetting),
    (stored) => {
        for (const input of sidebarSettingInputs) {
            input.checked = stored[input.dataset.stwSidebarSetting] === true;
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
        const change = changes[input.dataset.stwSidebarSetting];
        if (change) {
            input.checked = change.newValue === true;
        }
    }

    if (!changes.categories && !assignmentStorage.isChange(changes)) {
        return;
    }

    readSettings(({ categories, assignments }) => {
        if (!document.querySelector(DOM_SELECTORS.categoryEditor)) {
            renderCategories(categories, assignments);
        }
    });
});
