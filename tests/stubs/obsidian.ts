export class Notice {
    constructor(
        public message?: string,
        public timeout?: number
    ) {}
}

export class TAbstractFile {
    path = "";
    name = "";
}

export class TFile extends TAbstractFile {
    basename = "";
    extension = "";
    stat = { ctime: 0, mtime: 0, size: 0 };

    constructor(path = "") {
        super();
        this.path = path;
        const parts = path.split("/");
        this.name = parts[parts.length - 1] ?? path;
        const dotIndex = this.name.lastIndexOf(".");
        this.basename =
            dotIndex >= 0 ? this.name.slice(0, dotIndex) : this.name;
        this.extension = dotIndex >= 0 ? this.name.slice(dotIndex + 1) : "";
    }
}

export class TFolder extends TAbstractFile {
    children: TAbstractFile[] = [];

    constructor(path = "") {
        super();
        this.path = path;
        const parts = path.split("/");
        this.name = parts[parts.length - 1] ?? path;
    }

    isRoot(): boolean {
        return this.path === "" || this.path === "/";
    }
}

export function setIcon(_el: HTMLElement, _iconId: string): void {}

export function normalizePath(p: string): string {
    return p.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

export class Component {
    load(): void {}
    unload(): void {}
    addChild<T>(child: T): T {
        return child;
    }
}

export class Menu {
    addItem(_cb: (item: unknown) => void): this {
        return this;
    }
    addSeparator(): this {
        return this;
    }
    showAtMouseEvent(_event: MouseEvent): this {
        return this;
    }
}

export async function requestUrl(): Promise<{
    status: number;
    headers: Record<string, string>;
    arrayBuffer: ArrayBuffer;
}> {
    return { status: 200, headers: {}, arrayBuffer: new ArrayBuffer(0) };
}
