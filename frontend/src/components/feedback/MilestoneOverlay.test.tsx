import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Dialog } from "../ui/Dialog";
import { FeedbackProvider, useMilestoneFeedback } from "./FeedbackProvider";
function Harness() {
  const emit=useMilestoneFeedback();
  const [open,setOpen]=useState(true),[nested,setNested]=useState(false);
  return <><button>Background action</button>{open ? <Dialog title="Outer" onClose={()=>setOpen(false)}>
    <button onClick={()=>emit({kind:"estimate_approved",eventKey:"one"})}>Complete in outer</button>
    <button onClick={()=>setNested(true)}>Open nested</button>
    {nested ? <Dialog title="Inner" onClose={()=>setNested(false)}>
      <button onClick={()=>emit({kind:"payment_receipt_verified",eventKey:"two"})}>Complete in inner</button>
    </Dialog> : null}
  </Dialog> : null}</>;
}
it("keeps centered success operable while isolating background and trapping the combined top-modal boundary", async()=>{
  const user=userEvent.setup();
  render(<FeedbackProvider><Harness/></FeedbackProvider>);
  const outer=screen.getByRole("dialog",{name:"Outer"});
  const trigger=within(outer).getByRole("button",{name:"Complete in outer"});
  await user.click(trigger);
  const dismiss=screen.getByRole("button",{name:"Dismiss Estimate approved"});
  await waitFor(()=>expect(dismiss.closest("[inert]")).toBeNull());
  expect(screen.getByRole("status",{name:"Application announcements"}).closest("[inert]")).toBeNull();
  expect(screen.getByText("Background action").closest("[inert]")).not.toBeNull();
  within(outer).getByRole("button",{name:"Open nested"}).focus();
  await user.tab();expect(dismiss).toHaveFocus();
  await user.tab();expect(within(outer).getByRole("button",{name:"Close Outer"})).toHaveFocus();
  await user.tab({shift:true});expect(dismiss).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("button",{name:"Dismiss Estimate approved"})).toBeNull();
  expect(outer).toBeInTheDocument();expect(trigger).toHaveFocus();
  await user.click(within(outer).getByRole("button",{name:"Open nested"}));
  const inner=screen.getByRole("dialog",{name:"Inner"});
  await user.click(within(inner).getByRole("button",{name:"Complete in inner"}));
  const nestedDismiss=screen.getByRole("button",{name:"Dismiss Payment receipt verified"});
  await waitFor(()=>expect(nestedDismiss.closest("[inert]")).toBeNull());
  expect(outer.closest("[inert]")).not.toBeNull();
  expect(screen.getByText("Background action").closest("[inert]")).not.toBeNull();
  await user.tab();expect(nestedDismiss).toHaveFocus();
  await user.click(nestedDismiss);
  expect(inner).toBeInTheDocument();
  expect(within(inner).getByRole("button",{name:"Complete in inner"})).toHaveFocus();
});

it("automatically restores focus when the success close button owns focus inside a real modal",()=>{
  vi.useFakeTimers();
  try {
    render(<FeedbackProvider><Harness/></FeedbackProvider>);
    act(()=>vi.advanceTimersByTime(1));
    const outer=screen.getByRole("dialog",{name:"Outer"});
    const trigger=within(outer).getByRole("button",{name:"Complete in outer"});
    trigger.focus();fireEvent.click(trigger);
    const dismiss=screen.getByRole("button",{name:"Dismiss Estimate approved"});
    fireEvent.load(document.querySelector(".milestone-art__gif")!);
    dismiss.focus();fireEvent.pointerEnter(dismiss.closest("article")!);
    act(()=>vi.advanceTimersByTime(3650));
    expect(dismiss).not.toBeInTheDocument();expect(trigger).toHaveFocus();
    expect(outer).toBeInTheDocument();
    expect(screen.getByText("Background action").closest("[inert]")).not.toBeNull();
  } finally {cleanup();vi.useRealTimers();}
});
