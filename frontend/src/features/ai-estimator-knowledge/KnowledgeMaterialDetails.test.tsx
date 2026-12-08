import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { MaterialAttachmentField, type MaterialDetailsDataSource } from "./KnowledgeMaterialDetails";

afterEach(() => vi.unstubAllGlobals());

it("previews a compact material image after upload and revokes its URL on removal", async () => {
  const createObjectURL = vi.fn(() => "blob:material-preview");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }));
  const upload = vi.fn(async () => ({ id: "image-a", filename: "board.png" }));
  const source: MaterialDetailsDataSource = {
    key: ["material-test"], names: async () => ({ items: [] }), units: async () => ({ items: [] }),
    createName: vi.fn(), upload, download: vi.fn()
  };
  function Editor() {
    const [value, setValue] = useState<string>();
    return <MaterialAttachmentField compact image source={source} mainLineId="line-a" disabled={false}
      label="Material Image" value={value} change={setValue} />;
  }
  const user = userEvent.setup();
  render(<QueryClientProvider client={new QueryClient()}><Editor /></QueryClientProvider>);
  const file = new File(["image"], "board.png", { type: "image/png" });
  await user.upload(screen.getByLabelText("Material Image"), file);
  expect(await screen.findByAltText("Selected material")).toHaveAttribute("src", "blob:material-preview");
  expect(upload).toHaveBeenCalledWith("line-a", file);
  await user.click(screen.getByRole("button", { name: "Remove attachment" }));
  expect(screen.queryByAltText("Selected material")).not.toBeInTheDocument();
  await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:material-preview"));
});
