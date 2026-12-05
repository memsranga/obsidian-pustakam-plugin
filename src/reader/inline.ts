import type { FocusBlock, FocusInlineMark, FocusSentence } from "./types";
import type { TextRange } from "./sentences";

export interface InlineSegment {
    start: number;
    end: number;
    sentenceId: string | null;
    marks: FocusInlineMark[];
}

export interface SentenceGroup {
    sentenceId: string | null;
    segments: InlineSegment[];
}

export interface WordToken {
    text: string;
    start: number;
    end: number;
    isWord: boolean;
}

export function blockSegments(
    block: FocusBlock,
    sentences: readonly FocusSentence[],
    annotations: readonly TextRange[] = []
): InlineSegment[] {
    const points = new Set<number>([block.start, block.end]);
    for (const sentence of sentences) {
        points.add(sentence.start);
        points.add(sentence.end);
    }
    for (const mark of block.marks) {
        points.add(Math.max(block.start, mark.start));
        points.add(Math.min(block.end, mark.end));
    }
    for (const range of annotations) {
        if (range.start < block.end && range.end > block.start) {
            points.add(Math.max(block.start, range.start));
            points.add(Math.min(block.end, range.end));
        }
    }
    const sorted = [...points]
        .filter((point) => point >= block.start && point <= block.end)
        .sort((a, b) => a - b);

    const segments: InlineSegment[] = [];
    for (let i = 0; i < sorted.length - 1; i++) {
        const start = sorted[i];
        const end = sorted[i + 1];
        if (start === undefined || end === undefined || end <= start) continue;
        const sentence =
            sentences.find((s) => s.start <= start && s.end >= end) ?? null;
        segments.push({
            start,
            end,
            sentenceId: sentence?.id ?? null,
            marks: block.marks.filter((m) => m.start <= start && m.end >= end),
        });
    }
    return segments;
}

export function groupBySentence(
    segments: readonly InlineSegment[]
): SentenceGroup[] {
    const groups: SentenceGroup[] = [];
    for (const segment of segments) {
        const last = groups[groups.length - 1];
        if (last && last.sentenceId === segment.sentenceId) {
            last.segments.push(segment);
        } else {
            groups.push({
                sentenceId: segment.sentenceId,
                segments: [segment],
            });
        }
    }
    return groups;
}

export function splitWordTokens(text: string, baseOffset: number): WordToken[] {
    const out: WordToken[] = [];
    const re = /\S+/g;
    let last = 0;
    for (let match = re.exec(text); match !== null; match = re.exec(text)) {
        if (match.index > last) {
            out.push({
                text: text.slice(last, match.index),
                start: baseOffset + last,
                end: baseOffset + match.index,
                isWord: false,
            });
        }
        const start = baseOffset + match.index;
        const end = start + match[0].length;
        out.push({
            text: match[0],
            start,
            end,
            isWord: true,
        });
        last = match.index + match[0].length;
    }
    if (last < text.length) {
        out.push({
            text: text.slice(last),
            start: baseOffset + last,
            end: baseOffset + text.length,
            isWord: false,
        });
    }
    return out;
}
