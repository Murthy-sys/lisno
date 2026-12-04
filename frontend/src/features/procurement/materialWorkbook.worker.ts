import { parseMaterialWorkbookBuffer } from "./materialWorkbook";

self.onmessage = async (event: MessageEvent<ArrayBuffer>) => {
  self.postMessage(await parseMaterialWorkbookBuffer(event.data));
};
