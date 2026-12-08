import { parseMaterialCatalogueBuffer, parseMaterialWorkbookBuffer } from "./materialWorkbook";

self.onmessage = async (event: MessageEvent<{ buffer: ArrayBuffer; catalogue: boolean }>) => {
  const { buffer, catalogue } = event.data;
  self.postMessage(await (catalogue ? parseMaterialCatalogueBuffer(buffer) : parseMaterialWorkbookBuffer(buffer)));
};
