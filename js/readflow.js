/* =============================================================
   ReadFlow - A small, vanilla-JS reading helper
   -------------------------------------------------------------
   Two features in this build:
     1. Reading-position save & resume
        - Watches the article paragraphs with IntersectionObserver
        - Saves the topmost visible paragraph index to localStorage
        - On reload, offers a banner that scrolls back to that point
     2. Inline text highlighting
        - When the user selects text inside the article, shows a
          small popover with a Highlight button
        - Selection is wrapped in <mark class="rf-highlight"> via the
          Range API and persisted to localStorage
        - Clicking a saved highlight removes it
   -------------------------------------------------------------
   This script has no dependencies; everything is plain JS that
   runs in any modern browser.
   ============================================================= */

// Wrap the whole thing in an IIFE so we don't leak any names to
// the global scope. The pattern matches what the unit material
// has used for client-side scripts in earlier weeks.
(function () {
    "use strict";

    /* -----------------------------------------------------------
       Configuration - kept at the top so it's easy to tweak
       ----------------------------------------------------------- */
    const STORAGE_KEYS = {
        position: "readflow:position",   // map of articleId -> paragraph index
        highlights: "readflow:highlights" // map of articleId -> [highlight,...]
    };

    // Debounce delay for writing the reading position to storage.
    // Tracking is continuous, but we don't need to write on every
    // scroll tick - every couple of seconds is enough.
    const POSITION_WRITE_DELAY_MS = 1500;

    /* -----------------------------------------------------------
       Helpers
       ----------------------------------------------------------- */

    // Read-safe wrapper around localStorage. If storage is full or
    // disabled (private mode in some browsers) we just degrade
    // silently rather than throwing in the middle of the page.
    function storageGet(key) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : {};
        } catch (err) {
            console.warn("ReadFlow: could not read storage", err);
            return {};
        }
    }

    function storageSet(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (err) {
            console.warn("ReadFlow: could not write storage", err);
        }
    }

    // Each article needs a stable identifier so we can scope the
    // saved position and highlights to it. We use the pathname,
    // which is good enough for a static demo site.
    function getArticleId() {
        return window.location.pathname;
    }

    // Debounce - returns a function that delays calling fn until
    // there has been no further call within `wait` ms. We use this
    // for the reading-position write so we don't hit localStorage
    // dozens of times a second while scrolling.
    function debounce(fn, wait) {
        let timer = null;
        return function debounced(...args) {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => fn.apply(this, args), wait);
        };
    }

    // Announce something to screen-reader users via an ARIA live
    // region. The element is created lazily on first use.
    let liveRegion = null;
    function announce(message) {
        if (!liveRegion) {
            liveRegion = document.createElement("div");
            liveRegion.setAttribute("role", "status");
            liveRegion.setAttribute("aria-live", "polite");
            liveRegion.className = "rf-sr-only";
            document.body.appendChild(liveRegion);
        }
        // Clear first so the same message announces again if needed
        liveRegion.textContent = "";
        setTimeout(() => { liveRegion.textContent = message; }, 30);
    }


    /* ===========================================================
       FEATURE 1 - Reading position save & resume
       =========================================================== */

    // We use IntersectionObserver instead of listening to scroll
    // events. Scroll handlers fire on every pixel of movement and
    // force layout work on the main thread - on a long article
    // that becomes noticeable, especially on phones. The observer
    // only fires when paragraphs cross our threshold, which is
    // much cheaper.
    function setupPositionTracking(article) {
        const paragraphs = article.querySelectorAll("p");
        if (paragraphs.length === 0) return;

        // Tag each paragraph with an index so we can refer to it
        // later by data attribute. Using indices rather than DOM
        // refs survives a page reload.
        paragraphs.forEach((p, i) => {
            p.dataset.rfIndex = i;
        });

        // currentIndex holds the index of the topmost paragraph
        // that is currently in the upper part of the viewport.
        let currentIndex = 0;

        // The debounced writer for the saved position. We update
        // currentIndex on every observer callback, but only call
        // savePosition occasionally to avoid spamming storage.
        const savePosition = debounce(function () {
            const positions = storageGet(STORAGE_KEYS.position);
            positions[getArticleId()] = currentIndex;
            storageSet(STORAGE_KEYS.position, positions);
        }, POSITION_WRITE_DELAY_MS);

        // The rootMargin shrinks the effective viewport from the
        // top by 25% and the bottom by 50%. So a paragraph counts
        // as "current" only when it crosses into the upper-middle
        // of the screen - which feels closer to where a reader's
        // eyes actually are.
        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        // Whichever paragraph last crossed into the
                        // observation band becomes the "current" one.
                        // The saved position therefore reflects where
                        // the reader actually is right now, not where
                        // they have ever been - which matches what a
                        // reader expects on return.
                        const idx = parseInt(entry.target.dataset.rfIndex, 10);
                        if (!Number.isNaN(idx)) {
                            currentIndex = idx;
                            savePosition();
                        }
                    }
                });
            },
            {
                rootMargin: "-25% 0px -50% 0px",
                threshold: 0
            }
        );

        paragraphs.forEach((p) => observer.observe(p));
    }

    // Show a small banner near the top of the article inviting the
    // reader to resume from their previous position.
    function maybeShowResumeBanner(article) {
        const positions = storageGet(STORAGE_KEYS.position);
        const savedIndex = positions[getArticleId()];

        // Nothing saved yet, or saved position is the very start -
        // no point showing the banner.
        if (typeof savedIndex !== "number" || savedIndex <= 1) {
            return;
        }

        const targetParagraph = article.querySelector(
            `p[data-rf-index="${savedIndex}"]`
        );
        if (!targetParagraph) return;

        // Build the banner. We do this in plain DOM (rather than
        // innerHTML) so there's no chance of injecting unintended
        // markup if the article text were ever templated in.
        const banner = document.createElement("div");
        banner.className = "rf-resume-banner alert alert-info d-flex " +
                           "align-items-center justify-content-between";
        banner.setAttribute("role", "region");
        banner.setAttribute("aria-label", "Resume reading position");

        const text = document.createElement("div");
        text.innerHTML =
            "<strong>Welcome back.</strong> " +
            "You read up to here last time. Jump back to where you stopped?";

        const buttonGroup = document.createElement("div");
        buttonGroup.className = "rf-banner-actions";

        const resumeBtn = document.createElement("button");
        resumeBtn.type = "button";
        resumeBtn.className = "btn btn-primary btn-sm me-2";
        resumeBtn.textContent = "Resume";

        const dismissBtn = document.createElement("button");
        dismissBtn.type = "button";
        dismissBtn.className = "btn btn-outline-secondary btn-sm";
        dismissBtn.textContent = "Dismiss";

        buttonGroup.appendChild(resumeBtn);
        buttonGroup.appendChild(dismissBtn);
        banner.appendChild(text);
        banner.appendChild(buttonGroup);

        // Slide the banner in above the article body
        article.insertBefore(banner, article.firstChild);

        // Wire up the buttons. Resume uses smooth scrolling unless
        // the user has asked for reduced motion - in that case we
        // jump instantly, which is the more accessible choice.
        resumeBtn.addEventListener("click", () => {
            const reduced = window.matchMedia(
                "(prefers-reduced-motion: reduce)"
            ).matches;
            targetParagraph.scrollIntoView({
                behavior: reduced ? "auto" : "smooth",
                block: "center"
            });
            announce("Reading position restored");
            banner.remove();
        });

        dismissBtn.addEventListener("click", () => {
            banner.remove();
        });
    }


    /* ===========================================================
       FEATURE 2 - Inline text highlighting
       =========================================================== */

    // Strategy:
    //   - Listen for `mouseup` on the article. If there's a non-empty
    //     selection inside the article, show a small popover.
    //   - On Highlight, wrap the selected Range in a <mark> and save
    //     enough metadata to restore the highlight on next load.
    //   - On reload, walk the saved highlights and re-wrap them.
    //   - Clicking an existing highlight removes it.
    //
    // The Range API is the trickiest piece of this whole project,
    // because selections can span multiple text nodes. To keep things
    // reliable for a proof-of-concept I deliberately restrict saving
    // to selections that sit inside a single paragraph (and so a
    // single text node, in our markup). Cross-paragraph highlights
    // are common in browser extensions but they need a much more
    // elaborate anchoring strategy than is realistic here.

    let popover = null;

    function setupHighlighting(article) {
        // Restore any previously saved highlights for this article
        restoreHighlights(article);

        // Listen at the article level - using event delegation lets
        // a single listener handle clicks on every <mark> inside
        // the article, including ones we add later.
        article.addEventListener("mouseup", handleSelection);
        article.addEventListener("touchend", handleSelection);
        // Keyboard accessibility - Shift+arrow keys also create a
        // selection. We listen on the document because the user's
        // focus when keyboard-selecting may sit on the <body>, not
        // inside the article.
        document.addEventListener("keyup", (event) => {
            // Only fire when the key was one that can extend a
            // selection. This avoids running the whole handler on
            // every keypress.
            const selectionKeys = [
                "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown",
                "Home", "End", "PageUp", "PageDown"
            ];
            if (event.shiftKey && selectionKeys.indexOf(event.key) !== -1) {
                handleSelection();
            }
        });

        article.addEventListener("click", (event) => {
            if (event.target.classList.contains("rf-highlight")) {
                removeHighlight(event.target, article);
            }
        });
        // Keyboard activation - Enter or Space on a focused highlight
        // removes it. Matches the WAI-ARIA pattern for role="button".
        article.addEventListener("keydown", (event) => {
            if (event.target.classList.contains("rf-highlight") &&
                (event.key === "Enter" || event.key === " ")) {
                event.preventDefault();
                removeHighlight(event.target, article);
            }
        });

        // Hide the popover when clicking anywhere else
        document.addEventListener("mousedown", (event) => {
            if (popover && !popover.contains(event.target)) {
                hidePopover();
            }
        });
        // ... and also on Escape, the conventional dismiss key for
        // transient UI like this popover.
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && popover &&
                popover.style.display === "block") {
                hidePopover();
            }
        });
    }

    function handleSelection() {
        // Run after the browser has finalised the selection
        setTimeout(() => {
            const selection = window.getSelection();
            if (!selection || selection.isCollapsed) {
                hidePopover();
                return;
            }

            const text = selection.toString().trim();
            if (text.length === 0) {
                hidePopover();
                return;
            }

            // Only allow selections that sit entirely inside one
            // paragraph of the article. If the user has selected
            // across paragraphs, or outside the article, bail.
            const range = selection.getRangeAt(0);
            const startP = nearestParagraph(range.startContainer);
            const endP = nearestParagraph(range.endContainer);
            if (!startP || startP !== endP) {
                hidePopover();
                return;
            }

            showPopover(range, startP);
        }, 10);
    }

    function nearestParagraph(node) {
        let current = node;
        while (current && current !== document.body) {
            if (current.nodeType === Node.ELEMENT_NODE &&
                current.tagName === "P" &&
                current.dataset.rfIndex !== undefined) {
                return current;
            }
            current = current.parentNode;
        }
        return null;
    }

    function showPopover(range, paragraph) {
        if (!popover) {
            popover = document.createElement("div");
            popover.className = "rf-popover";
            // ARIA role + label so screen readers announce the
            // popover as it appears.
            popover.setAttribute("role", "toolbar");
            popover.setAttribute("aria-label", "Selection actions");

            const highlightBtn = document.createElement("button");
            highlightBtn.type = "button";
            highlightBtn.className = "btn btn-warning btn-sm";
            highlightBtn.textContent = "Highlight";
            highlightBtn.setAttribute("aria-label",
                "Highlight the selected text");
            highlightBtn.addEventListener("click", () => {
                applyHighlight();
            });

            popover.appendChild(highlightBtn);
            document.body.appendChild(popover);
        }

        // Position the popover just above the selection
        const rect = range.getBoundingClientRect();
        const top = window.scrollY + rect.top - popover.offsetHeight - 8;
        const left = window.scrollX + rect.left + (rect.width / 2);

        popover.style.top = top + "px";
        popover.style.left = left + "px";
        popover.style.display = "block";

        // Stash the current range and paragraph on the popover so
        // the click handler knows what to wrap
        popover._range = range.cloneRange();
        popover._paragraph = paragraph;
    }

    function hidePopover() {
        if (popover) popover.style.display = "none";
    }

    function applyHighlight() {
        if (!popover || !popover._range) return;

        const range = popover._range;
        const paragraph = popover._paragraph;

        // Capture the offsets relative to the paragraph's full text
        // content. We need these to restore on reload. Walking from
        // the paragraph to the selection's start/end gives us a
        // pair of integers that survive a serialise / restore round
        // trip, as long as the article markup doesn't change.
        const offsets = getOffsetsWithinParagraph(range, paragraph);
        const text = range.toString();

        // Wrap the range in a <mark>. surroundContents() throws if
        // the range crosses element boundaries - which we already
        // prevented in handleSelection - but we still guard for
        // safety.
        try {
            const mark = document.createElement("mark");
            mark.className = "rf-highlight";
            mark.dataset.rfStart = offsets.start;
            mark.dataset.rfEnd = offsets.end;
            mark.dataset.rfParagraph = paragraph.dataset.rfIndex;
            mark.title = "Click to remove highlight";
            // Keyboard accessibility: tabindex makes the mark focusable,
            // role="button" tells assistive tech how it behaves, and the
            // aria-label gives a meaningful announcement.
            mark.setAttribute("tabindex", "0");
            mark.setAttribute("role", "button");
            mark.setAttribute("aria-label",
                "Saved highlight. Activate to remove.");
            range.surroundContents(mark);

            saveHighlight({
                paragraph: paragraph.dataset.rfIndex,
                start: offsets.start,
                end: offsets.end,
                text: text
            });

            announce("Highlight saved");
        } catch (err) {
            console.warn("ReadFlow: could not highlight selection", err);
        }

        window.getSelection().removeAllRanges();
        hidePopover();
    }

    // Walk through the paragraph's text content counting characters
    // until we reach the range's start/end. This gives us absolute
    // offsets within the paragraph's plain-text view.
    function getOffsetsWithinParagraph(range, paragraph) {
        const walker = document.createTreeWalker(
            paragraph,
            NodeFilter.SHOW_TEXT,
            null
        );

        let charsSoFar = 0;
        let start = -1;
        let end = -1;
        let node;

        while ((node = walker.nextNode())) {
            const nodeLength = node.textContent.length;
            if (node === range.startContainer) {
                start = charsSoFar + range.startOffset;
            }
            if (node === range.endContainer) {
                end = charsSoFar + range.endOffset;
                break;
            }
            charsSoFar += nodeLength;
        }

        return { start: start, end: end };
    }

    function saveHighlight(highlight) {
        const all = storageGet(STORAGE_KEYS.highlights);
        const articleId = getArticleId();
        if (!all[articleId]) all[articleId] = [];
        all[articleId].push(highlight);
        storageSet(STORAGE_KEYS.highlights, all);
    }

    function removeHighlight(markEl, article) {
        // Find and remove the matching entry in storage. We match
        // on paragraph index plus start offset, which is unique
        // because a highlight can't start at the same position
        // twice (they'd overlap).
        const all = storageGet(STORAGE_KEYS.highlights);
        const articleId = getArticleId();
        const list = all[articleId] || [];

        const targetStart = parseInt(markEl.dataset.rfStart, 10);
        const targetPara = markEl.dataset.rfParagraph;

        all[articleId] = list.filter((h) =>
            !(String(h.paragraph) === String(targetPara) &&
              Number(h.start) === targetStart)
        );
        storageSet(STORAGE_KEYS.highlights, all);

        // Unwrap the <mark> - moving its children back into the
        // paragraph and then removing the mark itself.
        const parent = markEl.parentNode;
        while (markEl.firstChild) {
            parent.insertBefore(markEl.firstChild, markEl);
        }
        parent.removeChild(markEl);

        // Merge adjacent text nodes that we just split apart -
        // otherwise re-highlighting the same area later may compute
        // offsets incorrectly.
        parent.normalize();

        announce("Highlight removed");
    }

    function restoreHighlights(article) {
        const all = storageGet(STORAGE_KEYS.highlights);
        const list = all[getArticleId()] || [];
        if (list.length === 0) return;

        // Sort by paragraph then start offset descending. We wrap
        // each highlight back-to-front so earlier wraps don't shift
        // the offsets of later ones inside the same paragraph.
        const sorted = list.slice().sort((a, b) => {
            if (a.paragraph !== b.paragraph) {
                return Number(b.paragraph) - Number(a.paragraph);
            }
            return Number(b.start) - Number(a.start);
        });

        sorted.forEach((h) => {
            const paragraph = article.querySelector(
                `p[data-rf-index="${h.paragraph}"]`
            );
            if (!paragraph) return;
            wrapRangeByOffsets(paragraph, h);
        });
    }

    // Given absolute offsets within a paragraph's text content,
    // find the corresponding Range and wrap it in a <mark>.
    function wrapRangeByOffsets(paragraph, h) {
        const walker = document.createTreeWalker(
            paragraph,
            NodeFilter.SHOW_TEXT,
            null
        );

        let charsSoFar = 0;
        let startNode = null, endNode = null;
        let startOffsetInNode = 0, endOffsetInNode = 0;
        let node;

        while ((node = walker.nextNode())) {
            const nodeLength = node.textContent.length;

            if (startNode === null && charsSoFar + nodeLength >= h.start) {
                startNode = node;
                startOffsetInNode = h.start - charsSoFar;
            }
            if (charsSoFar + nodeLength >= h.end) {
                endNode = node;
                endOffsetInNode = h.end - charsSoFar;
                break;
            }
            charsSoFar += nodeLength;
        }

        if (!startNode || !endNode) return;

        try {
            const range = document.createRange();
            range.setStart(startNode, startOffsetInNode);
            range.setEnd(endNode, endOffsetInNode);

            const mark = document.createElement("mark");
            mark.className = "rf-highlight";
            mark.dataset.rfStart = h.start;
            mark.dataset.rfEnd = h.end;
            mark.dataset.rfParagraph = h.paragraph;
            mark.title = "Click to remove highlight";
            mark.setAttribute("tabindex", "0");
            mark.setAttribute("role", "button");
            mark.setAttribute("aria-label",
                "Saved highlight. Activate to remove.");
            range.surroundContents(mark);
        } catch (err) {
            // surroundContents can throw if the saved range no
            // longer matches the live DOM - for example, if the
            // article text has been changed since the highlight
            // was made. In that case we silently skip.
            console.warn("ReadFlow: skipping a saved highlight", err);
        }
    }


    /* ===========================================================
       Boot
       =========================================================== */

    function init() {
        const article = document.querySelector("[data-readflow-article]");
        if (!article) return;

        setupPositionTracking(article);
        maybeShowResumeBanner(article);
        setupHighlighting(article);
    }

    // Wait until the DOM is ready before grabbing references
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

})();
