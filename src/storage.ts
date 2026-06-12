const STORAGE_KEY = "decision-diary-fallback";

export async function loadPersistedData(): Promise<unknown> {
  if (window.electronAPI?.loadData) {
    return window.electronAPI.loadData();
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function persistData(data: unknown): Promise<void> {
  if (window.electronAPI?.saveData) {
    await window.electronAPI.saveData(data);
    return;
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export async function exportDecisionHtml(html: string): Promise<string | null> {
  if (window.electronAPI?.exportHtml) {
    return window.electronAPI.exportHtml(html);
  }

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
  return null;
}

export async function exportPlanText(content: string): Promise<string | null> {
  if (window.electronAPI?.chooseAndExportText) {
    return window.electronAPI.chooseAndExportText(content);
  }

  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "decision-plan.txt";
  a.click();
  URL.revokeObjectURL(url);
  return null;
}

export async function exportPlanPdf(html: string): Promise<string | null> {
  if (window.electronAPI?.chooseAndExportPdf) {
    return window.electronAPI.chooseAndExportPdf(html);
  }

  const printWindow = window.open("", "_blank");
  if (printWindow) {
    printWindow.document.write(html);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  }

  return null;
}

export async function exportDataBackup(data: unknown): Promise<string | null> {
  const content = JSON.stringify(data, null, 2);
  if (window.electronAPI?.exportDataJson) {
    return window.electronAPI.exportDataJson(content);
  }

  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "decision-diary-backup.json";
  a.click();
  URL.revokeObjectURL(url);
  return null;
}

export async function importDataBackup(): Promise<unknown | null> {
  if (window.electronAPI?.importDataJson) {
    return window.electronAPI.importDataJson();
  }

  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }

      const text = await file.text();
      try {
        resolve(JSON.parse(text));
      } catch {
        resolve(null);
      }
    };
    input.click();
  });
}
