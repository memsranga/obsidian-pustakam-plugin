const REMOVE_SELECTORS = [
    "script:not([type^='math/tex'])",
    "style",
    "noscript",
    "template",
    "iframe",
    "object",
    "embed",
    "canvas",
    "form",
    "button",
    "input",
    "select",
    "textarea",
    "dialog",
    "link",
    "nav",
    "aside",
    "[role='doc-toc']",
    ".toc-container",
    "[hidden]",
    "[role='navigation']",
    "[role='contentinfo']",
    "[role='banner']",
    "[role='complementary']",
    "[role='search']",
    "[role='dialog']",
    "[role='alert']",
    "[aria-hidden='true']",
    ".ltx_page_header",
    ".ltx_page_footer",
    ".ltx_page_navbar",
    ".ltx_note_outer",
    ".ltx_dates",
    ".arxiv-watermark",
].join(",");

const JUNK_PATTERN =
    /(?:^|[-_\s])(?:nav|navbar|navigation|menu|footer|subscribe|subscription|newsletter|signup|share|sharing|social|related|recommended|recommendations|promo|advert|advertisement|ads|sponsor|sponsored|cookie|consent|gdpr|popup|modal|overlay|paywall|comments?|breadcrumbs?|sidebar|widget|toolbar|masthead|skip-link|author-bio|more-stories|read-next|trending|pagination|site-header|global-header|top-bar)(?:[-_\s]|$)/i;

export const JUNK_TEXT =
    /^\s*(?:subscribe|sign up|join (?:our|the) newsletter|get the newsletter|share (?:this|on)|follow us|related (?:posts|articles|stories)|you (?:might|may) also like|recommended for you|read more|advertisement|we use cookies|more from|popular posts|trending now|leave a comment|\d+ comments?)\b/i;

export function textLength(el: Element): number {
    return (el.textContent ?? "").replace(/\s+/g, " ").trim().length;
}

function isVisiblyHidden(el: Element): boolean {
    const style = (el.getAttribute("style") ?? "")
        .replace(/\s+/g, "")
        .toLowerCase();
    return (
        style.includes("display:none") || style.includes("visibility:hidden")
    );
}

export function cleanDocument(root: Element): void {
    for (const el of Array.from(root.querySelectorAll(REMOVE_SELECTORS))) {
        if (el.localName !== "math") el.remove();
    }
    for (const el of Array.from(root.querySelectorAll("header, footer"))) {
        if (el.localName === "footer" || !el.closest("article")) el.remove();
    }
    const total = Math.max(1, textLength(root));
    for (const el of Array.from(root.querySelectorAll("[class], [id]"))) {
        if (!el.isConnected || el.closest("math")) continue;
        const label = `${typeof el.className === "string" ? el.className : ""} ${el.id}`;
        if (isVisiblyHidden(el)) {
            el.remove();
        } else if (
            JUNK_PATTERN.test(label) &&
            textLength(el) / total < 0.3 &&
            !el.querySelector("h1")
        ) {
            el.remove();
        }
    }
    for (const el of Array.from(
        root.querySelectorAll("div, section, p, li, span")
    )) {
        if (!el.isConnected) continue;
        const length = textLength(el);
        if (
            length > 0 &&
            length < 200 &&
            JUNK_TEXT.test(el.textContent ?? "")
        ) {
            el.remove();
        }
    }
}

export function linkDensity(el: Element): number {
    const total = textLength(el);
    if (total === 0) return 0;
    let links = 0;
    for (const a of Array.from(el.querySelectorAll("a"))) {
        links += textLength(a);
    }
    return Math.min(1, links / total);
}

export function proseScore(el: Element): number {
    let prose = 0;
    for (const p of Array.from(
        el.querySelectorAll("p, li, blockquote, pre, dd, figcaption")
    )) {
        if (p.parentElement?.closest("p, li, blockquote")) continue;
        let linkText = 0;
        for (const a of Array.from(p.querySelectorAll("a"))) {
            linkText += textLength(a);
        }
        prose += Math.max(0, textLength(p) - linkText);
    }
    if (prose === 0) prose = textLength(el) * 0.5;
    return prose * (1 - linkDensity(el));
}
