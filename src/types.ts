export const NEWTAB = 'glassly://newtab';

export interface Tab {
  id: number; url: string; title: string; favicon: string | null; loading: boolean;
  canGoBack: boolean; canGoForward: boolean; sleeping: boolean; audible: boolean;
}
export interface TabsState { tabs: Tab[]; activeId: number; blocked: number; blockerOn: boolean }
export interface Suggestion { url: string; title: string; favicon?: string | null; kind: 'bookmark' | 'history' }
export interface Bookmark { url: string; title: string; favicon: string | null }
export interface Site { url: string; title: string; favicon: string | null; visits: number }
export interface Rect { x: number; y: number; width: number; height: number }

export interface GlasslyApi {
  platform: string;
  tabs: {
    state(): Promise<TabsState>; create(url?: string): Promise<number>; close(id: number): Promise<void>;
    activate(id: number): Promise<void>; action(id: number, name: 'back' | 'forward' | 'reload' | 'stop'): Promise<void>;
    sleep(id: number): Promise<void>; reorder(ids: number[]): Promise<void>;
  };
  submit(id: number, text: string): Promise<void>;
  layout(l: { web: Rect | null; ai: Rect | null; overlay: boolean }): void;
  ai: { summarize(): Promise<void>; ask(prompt: string): Promise<void>; reload(): Promise<void> };
  bookmarks: { list(): Promise<Bookmark[]>; toggle(b: Bookmark): Promise<Bookmark[]> };
  history: { search(q: string): Promise<Suggestion[]>; top(): Promise<Site[]>; clear(): Promise<void> };
  blocker: { toggle(): Promise<boolean> };
  win: { minimize(): Promise<void>; maximize(): Promise<void>; close(): Promise<void> };
  on(channel: 'tabs:state', cb: (s: TabsState) => void): () => void;
  on(channel: 'ui:command' | 'ui:toast', cb: (s: string) => void): () => void;
  on(channel: 'win:maximized', cb: (s: boolean) => void): () => void;
}

declare global { interface Window { glassly: GlasslyApi } }
