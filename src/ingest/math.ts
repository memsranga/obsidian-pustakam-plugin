const MATHML_NS = "http://www.w3.org/1998/Math/MathML";

export function texOf(math: Element): string | undefined {
    const alt = math.getAttribute("alttext")?.trim();
    if (alt) return alt;
    for (const annotation of Array.from(
        math.getElementsByTagName("annotation")
    )) {
        const encoding = annotation.getAttribute("encoding") ?? "";
        const tex = (annotation.textContent ?? "").trim();
        if (/tex/i.test(encoding) && tex) return tex;
    }
    return undefined;
}

export function mathFallbackText(math: Element): string {
    const tex = texOf(math);
    if (tex) return tex.replace(/\s+/g, " ");
    const clone = math.cloneNode(true) as Element;
    for (const annotation of Array.from(
        clone.getElementsByTagName("annotation")
    )) {
        annotation.remove();
    }
    return (clone.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function isDisplayMath(math: Element): boolean {
    if (math.getAttribute("display") === "block") return true;
    const parent = math.parentElement;
    return (
        parent !== null &&
        /\b(katex-display|MathJax_Display|mwe-math-mathml-display)\b/.test(
            parent.className
        )
    );
}

export function normalizeMath(doc: Document): void {
    for (const katex of Array.from(doc.querySelectorAll(".katex"))) {
        const math = katex.querySelector("math");
        if (!math) continue;
        if (katex.parentElement?.classList.contains("katex-display")) {
            math.setAttribute("display", "block");
        }
        katex.replaceWith(math);
    }
    for (const container of Array.from(doc.querySelectorAll("mjx-container"))) {
        const math = container.querySelector("math");
        if (!math) {
            container.remove();
            continue;
        }
        if (container.getAttribute("display") === "true") {
            math.setAttribute("display", "block");
        }
        container.replaceWith(math);
    }
    for (const script of Array.from(
        doc.querySelectorAll('script[type^="math/tex"]')
    )) {
        const tex = (script.textContent ?? "").trim();
        const math = doc.createElementNS(MATHML_NS, "math");
        math.setAttribute("alttext", tex);
        if (/mode=display/.test(script.getAttribute("type") ?? "")) {
            math.setAttribute("display", "block");
        }
        const mtext = doc.createElementNS(MATHML_NS, "mtext");
        mtext.textContent = tex;
        math.appendChild(mtext);
        script.replaceWith(math);
    }
    for (const el of Array.from(
        doc.querySelectorAll(
            ".MathJax, .MathJax_Display, .MathJax_Preview, .MJX_Assistive_MathML"
        )
    )) {
        el.remove();
    }
    for (const img of Array.from(
        doc.querySelectorAll(
            "img.mwe-math-fallback-image-inline, img.mwe-math-fallback-image-display"
        )
    )) {
        img.remove();
    }
}
