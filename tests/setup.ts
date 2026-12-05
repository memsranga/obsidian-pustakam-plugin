if (typeof HTMLElement !== "undefined") {
    const proto = HTMLElement.prototype as unknown as {
        empty?: () => void;
    };
    if (!proto.empty) {
        proto.empty = function (this: HTMLElement) {
            this.replaceChildren();
        };
    }
}

export {};
