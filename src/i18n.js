/** Shared localization for SimpleTwitch's options and content scripts. */
(() => {
    const SELECTOR_I18N = '[data-i18n]';
    const SELECTOR_I18N_PLACEHOLDER = '[data-i18n-placeholder]';
    const SELECTOR_I18N_ARIA_LABEL = '[data-i18n-aria-label]';

    // Resolves an extension message and falls back to its key when a translation is missing.
    function getMessage(key, substitutions) {
        return chrome.i18n.getMessage(key, substitutions) || key;
    }

    // Translates visible text, input placeholders and accessible labels from their message keys.
    function localizePage() {
        document.documentElement.lang = chrome.i18n.getUILanguage() || 'en';

        document.querySelectorAll(SELECTOR_I18N).forEach((element) => {
            element.textContent = getMessage(element.dataset.i18n);
        });

        document.querySelectorAll(SELECTOR_I18N_PLACEHOLDER).forEach((element) => {
            element.placeholder = getMessage(element.dataset.i18nPlaceholder);
        });

        document.querySelectorAll(SELECTOR_I18N_ARIA_LABEL).forEach((element) => {
            element.setAttribute('aria-label', getMessage(element.dataset.i18nAriaLabel));
        });
    }

    globalThis.extensionI18n = Object.freeze({ getMessage, localizePage });
})();
