---
pustakam-icon: lucide:scan-text
pustakam-cover: "linear-gradient(135deg, #fdfcfb 0%, #e2d1c3 100%)"
pustakam-font: serif
pustakam-locked: true
tether: true
tether_annotations:
  version: 1
  items:
    - id: tether-demo-note-1
      start: 547
      end: 668
      quote: "All annotations are stored in the page's tether_annotations frontmatter so the article text remains clean plain Markdown."
      prefix: "w, edit, or delete saved notes. "
      suffix: "\n\nWhen you need to revise an imp"
      color: yellow
      comment: "Frontmatter storage keeps the Markdown body portable."
      createdAt: "2026-12-05T00:00:00.000Z"
      updatedAt: "2026-12-05T00:00:00.000Z"
tags:
  - pustakam
  - tether
  - reading
---

Tether is an optional reading mode enabled in Pustakam settings. It provides Focus Read, a full-window reader with a toggleable five-line lightbox ruler alongside sentence and word hover highlights.

Articles from web pages and arXiv can be imported directly into the current note or saved as a linked subpage. Newly generated Tether pages are locked by default to prevent accidental edits while reading.

Select any passage in Focus Read to save a highlight or attach a comment. Open the annotations panel to review, edit, or delete saved notes. All annotations are stored in the page's `tether_annotations` frontmatter so the article text remains clean plain Markdown.

When you need to revise an imported note, choose Unlock to edit from the page controls. Text selection, copying, and annotations continue to work while a page stays locked.
