import { createSubscriber } from "svelte/reactivity";

export class ReactiveSignal {
    private listeners = new Set<() => void>();
    private subscribe: () => void;

    constructor(onEmpty?: () => void) {
        this.subscribe = createSubscriber((update) => {
            this.listeners.add(update);
            return () => {
                this.listeners.delete(update);
                if (this.listeners.size === 0) {
                    onEmpty?.();
                }
            };
        });
    }

    get subscriberCount(): number {
        return this.listeners.size;
    }

    track(): void {
        this.subscribe();
    }

    notify(): void {
        for (const fn of this.listeners) {
            fn();
        }
    }
}

export class PluginReactiveState {
    readonly favorites = new ReactiveSignal();
    readonly settings = new ReactiveSignal();
    private fileSignals = new Map<string, ReactiveSignal>();

    trackFile(path: string): void {
        let signal = this.fileSignals.get(path);
        if (!signal) {
            signal = new ReactiveSignal(() => {
                if (this.fileSignals.get(path) === signal) {
                    this.fileSignals.delete(path);
                }
            });
            this.fileSignals.set(path, signal);
        }
        signal.track();
    }

    notifyFile(path: string): void {
        this.fileSignals.get(path)?.notify();
    }

    notifyAllFiles(): void {
        for (const signal of this.fileSignals.values()) {
            signal.notify();
        }
    }

    clearFile(path: string): void {
        const signal = this.fileSignals.get(path);
        if (!signal) return;
        signal.notify();
        if (signal.subscriberCount === 0) {
            this.fileSignals.delete(path);
        }
    }

    migrateFilePath(oldPath: string, newPath: string): void {
        const oldSignal = this.fileSignals.get(oldPath);
        oldSignal?.notify();
        if (oldSignal && oldSignal.subscriberCount === 0) {
            this.fileSignals.delete(oldPath);
        }
        this.fileSignals.get(newPath)?.notify();
    }
}
