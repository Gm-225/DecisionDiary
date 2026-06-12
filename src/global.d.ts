declare global {
  interface Window {
    electronAPI?: {
      loadData?: () => Promise<unknown>;
      saveData?: (payload: unknown) => Promise<boolean>;
      exportHtml?: (html: string) => Promise<string | null>;
      chooseAndExportText?: (content: string) => Promise<string | null>;
      chooseAndExportPdf?: (html: string) => Promise<string | null>;
      exportDataJson?: (content: string) => Promise<string | null>;
      importDataJson?: () => Promise<unknown>;
    };
  }
}

export {};
