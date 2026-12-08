interface EagleItem {
  readonly id: string;
  readonly name: string;
  readonly ext: string;
  readonly fileURL: string;
  readonly isDeleted?: boolean;
  tags: string[];
  save: () => Promise<boolean>;
}

declare const eagle: {
  onPluginCreate: (callback: (plugin: unknown) => void) => void;
  onThemeChanged: (callback: (theme: string) => void) => void;
  onLibraryChanged: (callback: (libraryPath: string) => void) => void;
  app: {
    theme: string;
    /** Interface language, e.g. "en", "ja_JP". */
    locale: string;
    isDarkColors: () => boolean;
  };
  /** https://developer.eagle.cool/plugin-api/api/dialog */
  dialog: {
    showMessageBox: (options: {
      message: string;
      title?: string;
      detail?: string;
      buttons?: string[];
      type?: "none" | "info" | "error" | "question" | "warning";
      /** Electron options; Eagle documents the API as Electron-like but does not list these. */
      defaultId?: number;
      cancelId?: number;
    }) => Promise<{ response: number }>;
  };
  library: {
    path: string;
  };
  item: {
    get: (options: {
      ext?: string;
      fields?: string[];
    }) => Promise<Partial<EagleItem>[]>;
    getById: (id: string) => Promise<EagleItem | null | undefined>;
    getSelected: () => Promise<EagleItem[]>;
    count: (options: { ext?: string }) => Promise<number>;
    countSelected: () => Promise<number>;
  };
};

declare const i18next: {
  t: (key: string) => string;
};
