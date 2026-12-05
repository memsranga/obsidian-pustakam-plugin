export function decodeHtml(bytes: Uint8Array, contentType: string): string {
    const label =
        charsetFrom(contentType) ?? sniffMetaCharset(bytes) ?? "utf-8";
    try {
        const decoded: unknown = new TextDecoder(label).decode(bytes);
        if (typeof decoded === "string") return decoded;
        return Array.from(bytes, (b) => String.fromCharCode(b)).join("");
    } catch {
        return new TextDecoder("utf-8").decode(bytes);
    }
}

function charsetFrom(contentType: string): string | undefined {
    return /charset\s*=\s*"?([\w-]+)/i.exec(contentType)?.[1]?.toLowerCase();
}

function sniffMetaCharset(bytes: Uint8Array): string | undefined {
    const head = new TextDecoder("utf-8").decode(bytes.subarray(0, 4096));
    return (
        /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i
            .exec(head)?.[1]
            ?.toLowerCase() ??
        /<meta[^>]+content\s*=\s*["'][^"']*charset=([\w-]+)/i
            .exec(head)?.[1]
            ?.toLowerCase()
    );
}

export function isPdf(bytes: Uint8Array, contentType: string): boolean {
    if (/application\/pdf/i.test(contentType)) return true;
    return (
        bytes[0] === 0x25 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x44 &&
        bytes[3] === 0x46
    );
}
