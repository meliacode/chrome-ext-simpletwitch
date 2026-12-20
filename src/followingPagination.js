/** Twitch's native pagination, with the filtered viewport held in place while batches load. */
(() => {
    const PAGINATION_TRIGGER_SELECTOR = ':scope > .scrollable-trigger__wrapper';
    const ROOT_SCROLLER_SELECTOR = '[data-a-target="root-scroller"]';
    const PRELOADING_ATTRIBUTE = 'data-stw-preloading';
    const PINNED_CONTENT_ATTRIBUTE = 'data-stw-pagination-pinned';
    const RETRY_SCROLL_DISTANCE = 400;
    const CHANNEL_LOAD_RETRY_MS = 1500;
    const CHANNEL_LOAD_IDLE_MS = 6000;
    const PAGINATION_PROBE_MS = 120;
    const SCROLL_OFFSET_PROPERTY = '--simpletwitch-pagination-offset';

    // Owns one pagination run for the current Following Channels list.
    function createFollowingPagination(isFollowingPage, scheduleRender) {
        let channelLoading;

        // Keep the headings and controls in place as Twitch scrolls its own list beneath them.
        function pinFollowingContent(loading) {
            const { channelList, scroller } = loading;
            const pinnedContent = [];

            for (let element = channelList; element && element !== scroller; element = element.parentElement) {
                for (let sibling = element.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
                    sibling.setAttribute(PINNED_CONTENT_ATTRIBUTE, '');
                    pinnedContent.push(sibling);
                }
            }

            loading.pinnedContent = pinnedContent;
            loading.syncScrollOffset = () => {
                scroller.style.setProperty(SCROLL_OFFSET_PROPERTY, `${scroller.scrollTop - loading.previousTop}px`);
            };
            scroller.addEventListener('scroll', loading.syncScrollOffset, { passive: true });
            scroller.setAttribute(PRELOADING_ATTRIBUTE, '');
            loading.syncScrollOffset();
        }

        // Briefly back up on a retry so Twitch's trigger can leave and reenter the viewport.
        function requestNextChannelBatch(loading, retry = false) {
            const { trigger, scroller } = loading;
            if (retry) {
                scroller.scrollBy({ top: -RETRY_SCROLL_DISTANCE, behavior: 'instant' });
                loading.syncScrollOffset();
            }

            loading.scrollTimer = window.setTimeout(() => {
                if (isFollowingPage() && trigger.isConnected && !document.hidden) {
                    (trigger.firstElementChild || trigger).scrollIntoView({ block: 'end', behavior: 'instant' });
                    loading.syncScrollOffset();
                }
            }, PAGINATION_PROBE_MS);
        }

        // Cancels the next scroll, retry and idle callbacks before starting a new batch.
        function clearChannelLoadTimers(loading) {
            window.clearTimeout(loading.scrollTimer);
            window.clearTimeout(loading.retryTimer);
            window.clearTimeout(loading.idleTimer);
        }

        // Releases the viewport compensation and restores the original scroll position.
        function finishChannelLoading(loading) {
            clearChannelLoadTimers(loading);
            const { scroller, syncScrollOffset, pinnedContent } = loading;
            if (!syncScrollOffset) {
                return;
            }

            scroller.removeEventListener('scroll', syncScrollOffset);
            scroller.removeAttribute(PRELOADING_ATTRIBUTE);
            scroller.style.removeProperty(SCROLL_OFFSET_PROPERTY);
            for (const element of pinnedContent) {
                element.removeAttribute(PINNED_CONTENT_ATTRIBUTE);
            }
            loading.syncScrollOffset = undefined;
            loading.pinnedContent = undefined;
            if (isFollowingPage() && scroller.isConnected) {
                scroller.scrollTo({ top: loading.previousTop, behavior: 'instant' });
            }
            loading.previousTop = undefined;
        }

        // Discards the current run when the filter is cleared or the page changes.
        function stopChannelLoading() {
            if (channelLoading) {
                finishChannelLoading(channelLoading);
                channelLoading = undefined;
            }
        }

        // Tracks new channel logins instead of DOM nodes, so recycled cards can also advance pagination.
        function update(channelList, loadedLogins, enabled) {
            const trigger = channelList?.parentElement?.querySelector(PAGINATION_TRIGGER_SELECTOR);
            if (!enabled || !trigger) {
                stopChannelLoading();
                return;
            }

            if (document.hidden) {
                return;
            }

            if (channelLoading?.trigger !== trigger || channelLoading.channelList !== channelList) {
                stopChannelLoading();
                const scroller = trigger.closest(ROOT_SCROLLER_SELECTOR);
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

        // Rechecks pagination when a background tab becomes visible again.
        document.addEventListener('visibilitychange', () => {
            if (document.hidden && channelLoading?.previousTop !== undefined) {
                channelLoading.paused = true;
                finishChannelLoading(channelLoading);
            } else if (!document.hidden) {
                scheduleRender();
            }
        });

        return {
            update,
            // Lets the toolbar show loading feedback while a native scroll is in progress.
            get isLoading() {
                return channelLoading?.previousTop !== undefined;
            },
        };
    }

    globalThis.createFollowingPagination = createFollowingPagination;
})();
